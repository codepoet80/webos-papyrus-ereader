/**
 * EpubRenderer - JavaScript replacement for the KRF native plugin
 *
 * This component wraps Preader's ePub rendering engine (EpubReader, HTMLBook, PageFitter)
 * to provide a compatible interface with the original Kindle KRF plugin.
 *
 * The KRF plugin used "locations" (Amazon's word-position format).
 * We use byte positions internally but expose a percentage-based location system
 * that maps 0-100% of the book to locations 0-10000.
 */
enyo.kind({
	name: "EpubRenderer",
	kind: "Control",

	// Published properties
	published: {
		fontSize: 20,
		fontType: 0,      // 0=Georgia, 1=Verdana
		themeColor: 0     // 0=white, 1=sepia, 2=black
	},

	// Events that match KRF callbacks
	events: {
		onInitializeBookCompleted: "",
		onDoRefreshPage: "",
		onShowOverlays: "",
		onHideOverlays: "",
		onShowNoteHighlight: "",
		onHideNoteHighlight: "",
		onHideDeleteHighlightButton: "",
		onKrfPluginError: "",
		onEnableBackButton: "",
		onShowNotes: "",
		onHideNotes: "",
		onEndOfBook: ""
	},

	// Internal state
	epubReader: null,
	htmlBook: null,
	pageFitter: null,
	preloaderFitter: null,   // Separate PageFitter for background preloading
	currentStart: 0,
	currentEnd: 0,
	totalLength: 0,
	bookPath: null,
	bookReady: false,
	tocAvailable: false,
	navigationHistory: [],
	isAnimating: false,
	animationDirection: "next",

	// Page cache: stores pre-rendered HTML for adjacent pages so taps are instant
	// {nextHtml, nextStart, nextEnd, prevHtml, prevStart, prevEnd}
	// null values mean end/beginning of book; undefined means not yet cached
	pageCache: null,
	preloadToken: 0,     // Incremented to invalidate in-progress preloads
	preloadActive: false,

	// Two-page (spread) layout - see applyLayoutMode() and the fit* wrappers.
	// When active, one "page" on screen is two PageFitter pages side by side:
	// pageFitter.currStart = left page start, currEnd = right page end, so
	// every position/location consumer (bookmarks, high-water mark, sync,
	// progress) sees the spread as one page covering both.
	// When the setting is on, two pages are shown when the screen is book-shaped
	// and big enough (shouldUseTwoPage):
	//   TouchPad landscape   964px area, 1.37 wide  -> two pages
	//   Galaxy Fold, opened  614px area, 0.85 wide  -> two pages (either way up)
	//   TouchPad/iPad upright             0.75 wide -> one page
	//   Fold cover / phones               ~0.4 wide -> one page
	//   phones sideways      < 500px tall           -> one page (too few lines)
	TWO_PAGE_MIN_WIDTH: 560,   // page-container px: two pages of 250px+
	TWO_PAGE_MIN_HEIGHT: 500,  // window px
	TWO_PAGE_MIN_ASPECT: 0.8,  // window width / height
	SPREAD_GUTTER: 60,         // px between the two pages...
	SPREAD_GUTTER_NARROW: 40,  // ...or this when the area is under 800px (the Fold)
	twoPage: false,
	spreadPageWidth: 0,       // px width of one page (== container width when single)

	// Components
	components: [
		{name: "pageContainer", kind: "Control", className: "epub-page-container"},
		{name: "offscreen", kind: "Control", className: "epub-offscreen"},
		{name: "preloadOffscreen", kind: "Control", className: "epub-offscreen"}
	],

	/**
	 * Create - set up initial state
	 */
	create: function() {
		this.inherited(arguments);
		this.navigationHistory = [];
		this.applyTheme();
	},

	/**
	 * Rendered - get actual dimensions
	 */
	rendered: function() {
		this.inherited(arguments);
	},

	// ========================================
	// KRF-COMPATIBLE PUBLIC METHODS
	// ========================================

	/**
	 * Initialize and load a book
	 * @param {String} bookPath - Path to the ePub file
	 * @param {Number} location - Starting location (0-10000 scale, representing 0-100%)
	 * @param {String} highlightsJSON - JSON string of highlights (not implemented yet)
	 * @param {Number} animation - Animation state (ignored)
	 * @param {Number} fontSize - Font size (12-32)
	 * @param {Number} fontType - Font type (0=Georgia, 1=Verdana)
	 * @param {Number} theme - Theme color (0=white, 1=sepia, 2=black)
	 * @param {String} bookDbName - Database name for pre-imported book (optional)
	 */
	initializeBook: function(bookPath, location, highlightsJSON, animation, fontSize, fontType, theme, bookDbName) {
		this.log("Initializing book: " + bookPath + " at location " + location);

		this.bookPath = bookPath;
		this.initialLocation = location || 0;
		this.fontSize = fontSize || 20;
		this.fontType = fontType || 0;
		this.themeColor = theme || 0;
		this.bookReady = false;

		this.applyTheme();
		this.applyFont();

		// If we have a database name, load from the existing HTMLBook
		if (bookDbName) {
			this.log("Loading from existing database: " + bookDbName);
			this.loadFromDatabase(bookDbName);
		} else {
			// Fall back to loading from file
			this.log("No database name, loading from file");
			this.loadEpub(bookPath);
		}
	},

	/**
	 * Load book content from existing HTMLBook database
	 */
	loadFromDatabase: function(dbName) {
		var self = this;

		this.log("Creating HTMLBook from database: " + dbName);

		// Create HTMLBook with null reader - it will load from existing database
		this.htmlBook = new HTMLBook(null, false, dbName, function(book) {
			if (!book || !book.isReady) {
				self.log("Database load failed, book not ready");
				self.doKrfPluginError("Failed to load book from database");
				return;
			}

			self.totalLength = book.getLength();
			self.log("Book loaded from database. Total length: " + self.totalLength);
			self.tocAvailable = true;

			// Create the PageFitter for pagination
			var offscreenNode = self.$.offscreen.hasNode();
			if (!offscreenNode) {
				self.log("Warning: offscreen node not available yet");
				offscreenNode = document.createElement("div");
				offscreenNode.style.position = "absolute";
				offscreenNode.style.visibility = "hidden";
				offscreenNode.style.width = "100%";
				document.body.appendChild(offscreenNode);
			}

			self.pageFitter = new PageFitter(book, offscreenNode, 2);  // 2 = UTF-8 encoding
			self.preloaderFitter = new PageFitter(book, self.$.preloadOffscreen.hasNode(), 2);
			var chapterBreaksEnabled = self.isChapterBreaksEnabled();
			self.pageFitter.chapterBreaksEnabled = chapterBreaksEnabled;
			self.preloaderFitter.chapterBreaksEnabled = chapterBreaksEnabled;

			// Signal that the book is ready
			self.bookReady = true;
			self.doInitializeBookCompleted();

			// Go to the initial location
			if (self.initialLocation > 0) {
				self.gotoLocation(self.initialLocation);
			} else {
				self.refreshPage();
			}
		});
	},

	/**
	 * Load an ePub file (fallback for non-imported books)
	 */
	loadEpub: function(path) {
		var self = this;

		// Convert path to file:// URL if needed
		var fileUrl = path;
		if (fileUrl.indexOf("file://") !== 0 && fileUrl.indexOf("http") !== 0) {
			fileUrl = "file://" + path;
		}

		this.log("Loading ePub from file: " + fileUrl);

		// Create a File object to load the ePub
		var file = new File(fileUrl, function(loadedFile, caller) {
			if (loadedFile.failure || !loadedFile.ready) {
				self.doKrfPluginError("Failed to load ePub file: " + path);
				return;
			}

			self.log("File loaded, creating ZipFile...");

			// Create a ZipFile from the File (which is a ByteReader)
			var zipFile;
			try {
				zipFile = new ZipFile(loadedFile);
				if (zipFile.error !== 0) {
					self.doKrfPluginError("Failed to parse ZIP archive");
					return;
				}
			} catch (e) {
				self.doKrfPluginError("Failed to open ePub archive: " + e);
				return;
			}

			self.log("ZipFile created, parsing ePub...");

			// Create the EpubReader
			new EpubReader(zipFile, function(zip, reader) {
				if (reader == null) {
					self.doKrfPluginError("Failed to parse ePub file - may be corrupted or DRM protected");
					return;
				}

				self.epubReader = reader;
				self.tocAvailable = true;

				// Create the HTMLBook for chunked storage
				var dbName = "ereader_" + File.extractBasename(path).replace(/\.epub$/i, "");
				self.log("Creating HTMLBook with dbName: " + dbName);

				self.htmlBook = new HTMLBook(reader, false, dbName, function(book) {
					if (!book || !book.isReady) {
						self.doKrfPluginError("Failed to process ePub content");
						return;
					}

					self.totalLength = book.getLength();
					self.log("Book loaded. Total length: " + self.totalLength);

					// Create the PageFitter
					self.pageFitter = new PageFitter(book, self.$.offscreen.hasNode(), 2);  // 2 = UTF-8 encoding
					self.preloaderFitter = new PageFitter(book, self.$.preloadOffscreen.hasNode(), 2);
					var chapterBreaksEnabled = self.isChapterBreaksEnabled();
					self.pageFitter.chapterBreaksEnabled = chapterBreaksEnabled;
					self.preloaderFitter.chapterBreaksEnabled = chapterBreaksEnabled;

					// Signal that the book is ready
					self.bookReady = true;
					self.doInitializeBookCompleted();

					// Go to the initial location
					if (self.initialLocation > 0) {
						self.gotoLocation(self.initialLocation);
					} else {
						self.refreshPage();
					}
				});
			}, null);
		}, self);
	},

	/**
	 * Go to a specific location (0-10000 scale)
	 */
	gotoLocation: function(location) {
		if (!this.bookReady) return;
		this.clearPageCache();

		// Save current position to history
		if (this.currentStart > 0) {
			this.navigationHistory.push(this.currentStart);
		}

		// Convert location (0-10000) to byte position
		var bytePos = Math.floor((location / 10000) * this.totalLength);
		bytePos = Math.max(0, Math.min(bytePos, this.totalLength - 1));

		this.log("gotoLocation: " + location + " -> bytePos: " + bytePos);

		this.pageFitter.gotoPage(bytePos, true);
		this.refreshPage();
	},

	/**
	 * Go to a specific byte position
	 */
	gotoPosition: function(position) {
		if (!this.bookReady) return;
		this.clearPageCache();

		// Save current position to history
		if (this.currentStart > 0) {
			this.navigationHistory.push(this.currentStart);
		}

		position = Math.max(0, Math.min(parseInt(position), this.totalLength - 1));
		this.pageFitter.gotoPage(position, true);
		this.refreshPage();
	},

	/**
	 * Go to the beginning of the book
	 */
	gotoBeginning: function() {
		if (!this.bookReady) return;
		this.clearPageCache();

		this.navigationHistory.push(this.currentStart);
		this.pageFitter.gotoPage(0, false);
		this.refreshPage();
	},

	/**
	 * Go to Table of Contents (beginning for now)
	 */
	gotoTableOfContents: function() {
		this.gotoBeginning();
	},

	/**
	 * Go to location from search result
	 */
	gotoLocationSearchResult: function(location) {
		this.gotoLocation(location);
	},

	/**
	 * Navigate back in history
	 */
	historyBack: function() {
		this.clearPageCache();
		if (this.navigationHistory.length > 0) {
			var pos = this.navigationHistory.pop();
			this.pageFitter.gotoPage(pos, false);
			this.refreshPage();
		}
	},

	/**
	 * Check if history exists
	 */
	isHistoryBackExist: function() {
		return this.navigationHistory.length > 0 ? "true" : "false";
	},

	/**
	 * Check if basic reading mode is enabled (disables animations)
	 */
	isBasicReadingMode: function() {
		try {
			var settings = JSON.parse(localStorage.getItem("ereader_settings") || "{}");
			return settings.basicReadingMode === true;
		} catch (e) {
			return false;
		}
	},

	/**
	 * Check if chapter/spine-item boundaries should force a page break.
	 * Default OFF ("Apply chapter breaks" in Settings) - see
	 * HTMLBook.readFromReader for the confirmed import-time cost.
	 */
	isChapterBreaksEnabled: function() {
		try {
			var settings = JSON.parse(localStorage.getItem("ereader_settings") || "{}");
			return settings.chapterPageBreaks !== false;
		} catch (e) {
			return false;
		}
	},

	/**
	 * Whether the user has asked for a two-page layout (Settings > Two-page
	 * layout).  Default OFF.  Only takes effect when the screen is wide - see
	 * shouldUseTwoPage().
	 */
	isTwoPageSettingEnabled: function() {
		try {
			var settings = JSON.parse(localStorage.getItem("ereader_settings") || "{}");
			return settings.twoPageLayout === true;
		} catch (e) {
			return false;
		}
	},

	shouldUseTwoPage: function(containerWidth) {
		var w = window.innerWidth, h = window.innerHeight;
		return this.isTwoPageSettingEnabled() &&
			containerWidth >= this.TWO_PAGE_MIN_WIDTH &&
			h >= this.TWO_PAGE_MIN_HEIGHT &&
			h > 0 && (w / h) >= this.TWO_PAGE_MIN_ASPECT;
	},

	/**
	 * Decide single vs. two-page from the current container size and size the
	 * measuring (offscreen) nodes to match ONE page, so PageFitter fits text to
	 * exactly the width it will be shown at.  Idempotent; returns true when the
	 * mode or page width changed (callers must then drop the page cache).
	 */
	applyLayoutMode: function() {
		var container = this.$.pageContainer.hasNode();
		if (!container || container.offsetWidth <= 0) return false;

		var W = container.offsetWidth;
		var twoPage = this.shouldUseTwoPage(W);
		var gutter = W < 800 ? this.SPREAD_GUTTER_NARROW : this.SPREAD_GUTTER;
		var pageWidth = twoPage ? Math.floor((W - gutter) / 2) : W;

		// Keep images inside one page (PageFitter's old fixed cap was 900px,
		// wider than a single page of a spread).  Set every time: fitters are
		// recreated per book while the layout state carries over.
		if (this.pageFitter) this.pageFitter.maxImageWidth = pageWidth;
		if (this.preloaderFitter) this.preloaderFitter.maxImageWidth = pageWidth;

		if (twoPage === this.twoPage && pageWidth === this.spreadPageWidth) return false;
		this.twoPage = twoPage;
		this.spreadPageWidth = pageWidth;

		var sizeOffscreen = function(el) {
			if (!el) return;
			// Single mode: back to the stylesheet (width:100% minus 30px padding
			// each side == the container's width).  Two-page: exactly one page.
			el.style.width        = twoPage ? pageWidth + "px" : "";
			el.style.paddingLeft  = twoPage ? "0" : "";
			el.style.paddingRight = twoPage ? "0" : "";
		};
		sizeOffscreen(this.$.offscreen.hasNode());
		sizeOffscreen(this.$.preloadOffscreen.hasNode());

		this.log("Layout mode: " + (twoPage ? "two-page" : "single") + ", page width " + pageWidth + "px");
		return true;
	},

	/**
	 * Re-check the layout after a settings change; re-render only if it flipped.
	 */
	relayoutIfNeeded: function() {
		if (!this.bookReady) return;
		if (this.applyLayoutMode()) {
			this.clearPageCache();
			this.refreshPageInternal(0);
		}
	},

	/**
	 * Wrap two fitted pages as one spread.  Each half is absolutely positioned
	 * (see .epub-spread-page in common.css) with an explicit px width - no
	 * calc(), which webOS's old WebKit lacks.
	 */
	composeSpread: function(leftHtml, rightHtml) {
		var w = this.spreadPageWidth;
		return '<div class="epub-spread-page epub-spread-left" style="width:' + w + 'px">' + this._balanceHtml(leftHtml) + '</div>' +
		       '<div class="epub-spread-page epub-spread-right" style="width:' + w + 'px">' + this._balanceHtml(rightHtml) + '</div>';
	},

	/**
	 * A page is a byte range cut out of the book, and the book's own <div>
	 * and <hN> tags pass through to it (EpubReader keeps them), so a page can
	 * end inside an unclosed <div> or start with a stray </div> - typically
	 * at a chapter boundary.  Alone in the container that's harmless, but
	 * glued into a spread string it nests the right half inside the left or
	 * closes the left early, piling both pages onto one.  Parsing each page
	 * on its own closes what's open and drops what's stray.
	 */
	_balanceHtml: function(html) {
		if (!html) return "";
		var d = document.createElement("div");
		d.innerHTML = html;
		return d.innerHTML;
	},

	// ----------------------------------------
	// Fit wrappers.  In single mode these are exactly PageFitter's
	// getCurrPage/getNextPage/getPrevPage.  In two-page mode each fits two
	// consecutive pages and leaves the fitter at currStart = left start,
	// currEnd = right end, then calls back with the composed spread (or null
	// at the book's end/beginning, same contract as PageFitter).
	// ----------------------------------------

	fitCurr: function(fitter, size, callback) {
		if (!this.twoPage) { fitter.getCurrPage(size, callback); return; }
		var self = this;
		fitter.getCurrPage(size, function(left) {
			if (left === null) { callback(null); return; }
			self._fitRightPage(fitter, size, left, callback);
		});
	},

	fitNext: function(fitter, size, callback) {
		if (!this.twoPage) { fitter.getNextPage(size, callback); return; }
		var self = this;
		fitter.getNextPage(size, function(left) {
			if (left === null) { callback(null); return; }
			self._fitRightPage(fitter, size, left, callback);
		});
	},

	fitPrev: function(fitter, size, callback) {
		if (!this.twoPage) { fitter.getPrevPage(size, callback); return; }
		var self = this;
		// Fitting backward from the current spread's start gives the previous
		// spread's RIGHT page first, then its LEFT page.
		fitter.getPrevPage(size, function(right) {
			if (right === null) { callback(null); return; }
			var rightStart = fitter.currStart;
			var rightEnd   = fitter.currEnd;
			if (rightStart <= 0) {
				// Only one page's worth before us: show the opening spread
				// fitted forward, so page 1 is on the left.
				fitter.currStart = 0;
				self.fitCurr(fitter, size, callback);
				return;
			}
			fitter.getPrevPage(size, function(left) {
				if (left === null) {
					fitter.currStart = rightStart;
					fitter.currEnd   = rightEnd;
					callback(self.composeSpread(right, ""));
					return;
				}
				fitter.currEnd = rightEnd;   // currStart is already the left page's start
				callback(self.composeSpread(left, right));
			});
		});
	},

	/**
	 * Fitter is positioned on the left page; fit the page after it as the
	 * right page, then restore currStart to the left page's start.
	 */
	_fitRightPage: function(fitter, size, leftHtml, callback) {
		var self = this;
		var leftStart = fitter.currStart;
		var leftEnd   = fitter.currEnd;
		fitter.getNextPage(size, function(right) {
			if (right === null) {
				fitter.currEnd = leftEnd;      // end of book: right page is empty
			}
			fitter.currStart = leftStart;
			callback(self.composeSpread(leftHtml, right));
		});
	},

	getPageText: function() {
		var container = this.$.pageContainer.hasNode();
		if (!container) return "";
		return container.innerText || container.textContent || "";
	},

	/**
	 * Gather the plain text of the previous, current, and next pages without
	 * disturbing the reader's position or triggering a visible page turn.
	 *
	 * The current page comes from the live container; the adjacent pages are
	 * computed on preloaderFitter (the separate background PageFitter, so the
	 * user's pageFitter is never touched) and rendered into the hidden
	 * preloadOffscreen node purely to extract text.  Async because the fitter's
	 * binary search is callback-based.
	 *
	 * callback receives {prev, current, next} (strings; "" at book boundaries).
	 */
	getAdjacentPagesText: function(callback) {
		var self = this;
		var current = this.getPageText();

		if (!this.bookReady || !this.pageFitter || !this.preloaderFitter) {
			callback({prev: "", current: current, next: ""});
			return;
		}

		// Take ownership of preloaderFitter: cancel any in-flight preload so it
		// can't race us or overwrite our reads.  A later page turn reschedules it.
		this.preloadToken++;
		this.preloadActive = false;

		var size = this.getScreenHeight();
		var startPos = this.pageFitter.currStart;
		var endPos   = this.pageFitter.currEnd;
		var node     = this.$.preloadOffscreen.hasNode();

		var htmlToText = function(html) {
			if (!html) return "";
			if (node) {
				node.innerHTML = html;
				return node.innerText || node.textContent || "";
			}
			// Fallback: detached element (textContent works even without layout).
			var tmp = document.createElement("div");
			tmp.innerHTML = html;
			return tmp.textContent || "";
		};

		var syncToCurrent = function() {
			self.preloaderFitter.currStart = startPos;
			self.preloaderFitter.currEnd   = endPos;
			self.preloaderFitter.sanitizePosition = false;
		};

		syncToCurrent();
		this.preloaderFitter.getNextPage(size, function(nextHtml) {
			var nextText = htmlToText(nextHtml);
			syncToCurrent();
			self.preloaderFitter.getPrevPage(size, function(prevHtml) {
				var prevText = htmlToText(prevHtml);
				if (node) node.innerHTML = "";   // don't leave stale content behind
				callback({prev: prevText, current: current, next: nextText});
			});
		});
	},

	/**
	 * Return the word under the given viewport (client) coordinates, or "".
	 * Used by the dictionary look-up feature (Define mode).
	 *
	 * Implementation: a geometric hit-test.  We walk the page container's own
	 * text nodes and, using per-character Range rects, find the glyph the tap
	 * landed on (or the nearest glyph on that line).  This is self-contained —
	 * it only ever inspects text INSIDE the page container — so it is immune to
	 * overlays intercepting caretRangeFromPoint, and it works identically on
	 * webOS old WebKit and modern browsers.
	 *
	 * On failure it records a short reason in getLastWordFailReason() so callers
	 * can surface it for diagnosis.
	 */
	getWordAt: function(clientX, clientY) {
		this.clearWordHighlight();
		this._lastWordFailReason = "";

		var container = this.$.pageContainer.hasNode();
		if (!container) { this._lastWordFailReason = "no container"; return ""; }

		var hit = this._charAt(container, clientX, clientY);
		if (!hit) { this._lastWordFailReason = "no glyph at " + Math.round(clientX) + "," + Math.round(clientY); return ""; }

		var result = this._expandWord(hit.node, hit.index);
		if (!result || !result.word) { this._lastWordFailReason = "not a word char"; return ""; }

		this._applyHighlight(result.range);
		this.log("getWordAt: picked '" + result.word + "'");
		return result.word;
	},

	getLastWordFailReason: function() {
		return this._lastWordFailReason || "";
	},

	// Find the text node + character index whose glyph rect is under (x, y),
	// or the nearest glyph on the same line.  Returns {node, index} or null.
	_charAt: function(container, x, y) {
		var TOL = 3;
		var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null, false);
		var node, best = null, bestDist = Infinity;
		while ((node = walker.nextNode())) {
			var val = node.nodeValue || "";
			if (!val.replace(/\s/g, "").length) continue;

			var range = document.createRange();
			range.selectNodeContents(node);

			// Quick reject: does any line rect of this node sit near y?
			var rects = range.getClientRects();
			var onLine = false;
			for (var r = 0; r < rects.length; r++) {
				var rc = rects[r];
				if (y >= rc.top - TOL && y <= rc.bottom + TOL) { onLine = true; break; }
			}
			if (!onLine) continue;

			// Scan characters on the tapped line.
			for (var i = 0; i < val.length; i++) {
				range.setStart(node, i);
				range.setEnd(node, i + 1);
				var cr = range.getBoundingClientRect();
				if (!cr || (cr.width === 0 && cr.height === 0)) continue;
				if (y < cr.top - TOL || y > cr.bottom + TOL) continue;   // different line
				if (x >= cr.left - TOL && x <= cr.right + TOL) {
					return { node: node, index: i };
				}
				var cx = (cr.left + cr.right) / 2;
				var d = Math.abs(cx - x);
				if (d < bestDist) { bestDist = d; best = { node: node, index: i }; }
			}
		}
		return best;
	},

	// Expand from a character index to the full word; returns {word, range}.
	_expandWord: function(node, index) {
		var text = node.nodeValue || "";
		if (!text) return null;
		if (index < 0) index = 0;
		if (index >= text.length) index = text.length - 1;

		var isWordChar = function(ch) { return /[A-Za-z0-9À-ɏ’'\-]/.test(ch); };

		// If we landed just off a word (a space/punctuation), nudge to a neighbour.
		if (!isWordChar(text.charAt(index))) {
			if (index > 0 && isWordChar(text.charAt(index - 1))) index--;
			else if (index < text.length - 1 && isWordChar(text.charAt(index + 1))) index++;
			else return null;
		}

		var start = index, end = index;
		while (start > 0 && isWordChar(text.charAt(start - 1))) start--;
		while (end < text.length && isWordChar(text.charAt(end))) end++;

		var word = this._cleanWord(text.substring(start, end));
		if (!word) return null;

		var range = document.createRange();
		range.setStart(node, start);
		range.setEnd(node, end);
		return { word: word, range: range };
	},

	_cleanWord: function(s) {
		if (!s) return "";
		// First whitespace-delimited token, then strip surrounding punctuation.
		var tok = String(s).replace(/\s+/g, " ").trim().split(" ")[0] || "";
		tok = tok.replace(/^[^A-Za-z0-9À-ɏ]+/, "").replace(/[^A-Za-z0-9À-ɏ'’\-]+$/, "");
		return tok;
	},

	// Wrap the word's range in a highlight span so the tapped word is visibly
	// marked while the definition is looked up / shown.  Cleared on popup close
	// or on the next lookup; a page navigation re-renders innerHTML and drops it.
	_applyHighlight: function(range) {
		try {
			var span = document.createElement("span");
			span.className = "define-highlight";
			range.surroundContents(span);
			this._highlightSpan = span;
		} catch (e) {
			// surroundContents throws if the range crosses element boundaries.
			// Rare for a single word; skip the highlight but keep the lookup.
			this._highlightSpan = null;
			this.log("getWordAt: highlight surroundContents failed: " + e);
		}
	},

	clearWordHighlight: function() {
		var s = this._highlightSpan;
		this._highlightSpan = null;
		if (s && s.parentNode) {
			var parent = s.parentNode;
			while (s.firstChild) parent.insertBefore(s.firstChild, s);
			parent.removeChild(s);
			if (parent.normalize) { try { parent.normalize(); } catch (e) {} }
		}
	},

	/**
	 * Check if page content is effectively blank
	 * Returns true if page contains only whitespace, empty tags, or non-visible content
	 */
	isBlankPage: function(html) {
		if (!html) return true;

		// Strip all HTML tags
		var textContent = html.replace(/<[^>]*>/g, '');

		// Strip whitespace and common invisible characters
		textContent = textContent.replace(/[\s\u00A0\u200B\u200C\u200D\uFEFF]/g, '');

		// If nothing left, it's blank
		return textContent.length === 0;
	},

	/**
	 * Navigate to next page.
	 * Serves from cache if available; falls back to live PageFitter computation.
	 */
	nextPage: function() {
		if (!this.bookReady) return;
		if (this.isAnimating) {
			// A tap during a page flip skips straight to its end and turns
			// again, so fast readers are never held up by the animation.
			// (During a fade or a page that is still being fitted, ignore it.)
			if (this._flip) this.finishFlip(); else return;
		}

		var useAnimation = !this.isBasicReadingMode();

		// Invalidate any in-progress preload so it doesn't corrupt pageFitter state
		if (this.preloadActive) {
			this.preloadToken++;
			this.preloadActive = false;
		}

		if (this.pageCache && this.pageCache.nextHtml !== undefined) {
			var html       = this.pageCache.nextHtml;
			var nextStart  = this.pageCache.nextStart;
			var nextEnd    = this.pageCache.nextEnd;
			this.pageCache = null;

			if (html === null) {
				// Cached end-of-book signal
				this.doEndOfBook("false");
				return;
			}

			// Apply the pre-computed position to pageFitter
			this.pageFitter.currStart = nextStart;
			this.pageFitter.currEnd   = nextEnd;

			if (useAnimation) {
				this.startSlideAnimation("next");
				this.displayPageWithAnimation(html);
			} else {
				this.displayPage(html);
			}
			return;
		}

		// Cache miss - compute normally (schedulePreload fires via displayPage)
		this.nextPageInternal(0);
	},

	/**
	 * Internal next page with blank page skip counter.
	 * Only called from nextPage() (after cache check) or recursively for blank skipping.
	 */
	nextPageInternal: function(blankSkipCount) {
		if (!this.bookReady) return;

		var screenHeight = this.getScreenHeight();
		var self = this;
		var useAnimation = !this.isBasicReadingMode();

		// Only start animation on first call (not during blank page skips)
		if (blankSkipCount === 0 && useAnimation) {
			this.startSlideAnimation("next");
		}

		self.fitNext(this.pageFitter, screenHeight, function(html) {
			if (html === null) {
				// End of book - reset animation
				self.resetAnimation();
				self.doEndOfBook("false");
				return;
			}

			// Check if page is blank and skip if so (max 5 consecutive blank pages)
			if (self.isBlankPage(html) && blankSkipCount < 5) {
				self.nextPageInternal(blankSkipCount + 1);
				return;
			}

			if (useAnimation) {
				self.displayPageWithAnimation(html);
			} else {
				self.displayPage(html);
			}
		});
	},

	/**
	 * Navigate to previous page.
	 * Serves from cache if available; falls back to live PageFitter computation.
	 */
	previousPage: function() {
		if (!this.bookReady) return;
		if (this.isAnimating) {
			// A tap during a page flip skips straight to its end and turns
			// again, so fast readers are never held up by the animation.
			// (During a fade or a page that is still being fitted, ignore it.)
			if (this._flip) this.finishFlip(); else return;
		}

		var useAnimation = !this.isBasicReadingMode();

		// Invalidate any in-progress preload
		if (this.preloadActive) {
			this.preloadToken++;
			this.preloadActive = false;
		}

		if (this.pageCache && this.pageCache.prevHtml !== undefined) {
			var html      = this.pageCache.prevHtml;
			var prevStart = this.pageCache.prevStart;
			var prevEnd   = this.pageCache.prevEnd;
			this.pageCache = null;

			if (html === null) {
				// Cached beginning-of-book signal
				this.doEndOfBook("true");
				return;
			}

			this.pageFitter.currStart = prevStart;
			this.pageFitter.currEnd   = prevEnd;

			if (useAnimation) {
				this.startSlideAnimation("prev");
				this.displayPageWithAnimation(html);
			} else {
				this.displayPage(html);
			}
			return;
		}

		// Cache miss - compute normally
		var self = this;
		var size = this.getScreenHeight();
		if (useAnimation) this.startSlideAnimation("prev");

		this.fitPrev(this.pageFitter, size, function(html) {
			if (html === null) {
				self.resetAnimation();
				self.doEndOfBook("true");
				return;
			}
			if (useAnimation) {
				self.displayPageWithAnimation(html);
			} else {
				self.displayPage(html);
			}
		});
	},

	/**
	 * Refresh/redraw the current page
	 */
	refreshPage: function() {
		// Every re-render path (open, rotate/resize, font change, jump) comes
		// through here, so this is where single <-> two-page is re-decided.
		if (this.applyLayoutMode()) this.clearPageCache();
		this.refreshPageInternal(0);
	},

	/**
	 * Internal refresh with blank page skip counter
	 */
	refreshPageInternal: function(blankSkipCount) {
		if (!this.bookReady) {
			return;
		}

		var screenHeight = this.getScreenHeight();
		var self = this;

		this.fitCurr(this.pageFitter, screenHeight, function(html) {
			if (html === null) {
				self.doKrfPluginError("Failed to render page");
				return;
			}

			// If current page is blank and we haven't skipped too many, move forward
			if (self.isBlankPage(html) && blankSkipCount < 5) {
				self.fitNext(self.pageFitter, screenHeight, function(nextHtml) {
					if (nextHtml === null) {
						// End of book, just show the blank page
						self.displayPage(html);
					} else {
						self.refreshPageInternal(blankSkipCount + 1);
					}
				});
				return;
			}

			self.displayPage(html);
		});
	},

	/**
	 * Set font size (12-32)
	 */
	setFontSize: function(size) {
		this.fontSize = size;
		this.applyFont();
		this.clearPageCache();
		if (this.bookReady) {
			this.refreshPage();
		}
	},

	/**
	 * Set font type (0=Georgia, 1=Verdana)
	 */
	setTypeFace: function(type) {
		this.fontType = type;
		this.applyFont();
		this.clearPageCache();
		if (this.bookReady) {
			this.refreshPage();
		}
	},

	/**
	 * Set theme color (0=white, 1=sepia, 2=black)
	 */
	setNightModeColor: function(color) {
		this.themeColor = color;
		this.applyTheme();
		this.clearPageCache();
		if (this.bookReady) {
			this.refreshPage();
		}
	},

	/**
	 * Check if font can be changed (always true for ePub)
	 */
	canChangeFont: function() {
		return "true";
	},

	/**
	 * Refresh highlights (not implemented yet)
	 */
	refreshHighlights: function(highlightsJSON) {
		// TODO: Implement highlight rendering
		this.log("refreshHighlights called (not implemented)");
	},

	/**
	 * Overlay state change handler
	 */
	overlayStateChange: function(state) {
		// Used by Kindle to show/hide toolbars
		this.log("overlayStateChange: " + state);
	},

	/**
	 * Get info for storing a bookmark
	 */
	getInfoForStoringBookmark: function() {
		var location = this.positionToLocation(this.currentStart);
		return JSON.stringify({
			"objects": [{
				"annotationType": "Bookmark",
				"start": this.currentStart.toString(),
				"end": this.currentEnd.toString(),
				"pagePosition": this.currentStart.toString(),
				"sentenceText": location + "#Page " + Math.floor(location / 100) + " of 100"
			}]
		});
	},

	/**
	 * Get info for storing a note
	 */
	getInfoForStoringNote: function() {
		var location = this.positionToLocation(this.currentStart);
		return JSON.stringify({
			"objects": [{
				"annotationType": "Note",
				"start": this.currentStart.toString(),
				"end": this.currentEnd.toString(),
				"pagePosition": this.currentStart.toString(),
				"sentenceText": location + "#"
			}]
		});
	},

	/**
	 * Get current POSIX timestamp
	 */
	getCurrentPOSIXTimeStamp: function() {
		return Math.floor(Date.now() / 1000).toString();
	},

	/**
	 * Convert position to location
	 */
	convertPositionToLocation: function(position) {
		return this.positionToLocation(parseInt(position)).toString();
	},

	/**
	 * Highlight user selected area (not implemented)
	 */
	highlightUserSelectedArea: function() {
		this.log("highlightUserSelectedArea (not implemented)");
		return "";
	},

	/**
	 * Delete selected highlight (not implemented)
	 */
	deleteSelectedHighlight: function() {
		this.log("deleteSelectedHighlight (not implemented)");
	},

	/**
	 * Get covering rect for position IDs (not implemented - for note indicators)
	 */
	getCoveringRectJSONForPositionIDs: function(positionString) {
		// Return empty result - notes won't be positioned correctly but won't crash
		return JSON.stringify({"objects": []});
	},

	/**
	 * Highlight position (not implemented)
	 */
	highlightThisPositionID: function(positionId) {
		this.log("highlightThisPositionID: " + positionId + " (not implemented)");
	},

	/**
	 * Highlight multiple positions (not implemented)
	 */
	highlightMultiplePositionIDs: function(positionId, numWords) {
		this.log("highlightMultiplePositionIDs (not implemented)");
	},

	/**
	 * Reset search
	 */
	resetSearch: function() {
		this.searchResults = [];
		this.log("Search reset");
	},

	/**
	 * Search for text in the book content
	 * @param {String} searchText - Text to search for
	 * @param {Function} callback - Called with array of {text, location, position} results
	 */
	searchBook: function(searchText, callback) {
		if (!this.htmlBook || !searchText || searchText.length < 2) {
			callback([]);
			return;
		}

		var self = this;
		var results = [];
		var searchLower = searchText.toLowerCase();
		var maxResults = 50;
		var chunkSize = 4096;
		var totalLength = this.totalLength;
		var currentPos = 0;
		var contextChars = 40;  // Characters of context on each side

		// Search function that processes chunks
		var searchChunk = function() {
			if (currentPos >= totalLength || results.length >= maxResults) {
				// Done searching
				self.searchResults = results;
				callback(results);
				return;
			}

			// Read a chunk
			var readLength = Math.min(chunkSize, totalLength - currentPos);
			self.htmlBook.read(currentPos, readLength, function(byteBuf) {
				if (!byteBuf || byteBuf.length === 0) {
					// Move to next chunk
					currentPos += chunkSize - 100;  // Overlap to catch matches at boundaries
					setTimeout(searchChunk, 0);
					return;
				}

				// Convert bytes to text (stripping HTML tags)
				var text = self.bytesToText(byteBuf);
				var textLower = text.toLowerCase();

				// Search for matches
				var index = 0;
				while ((index = textLower.indexOf(searchLower, index)) !== -1) {
					if (results.length >= maxResults) break;

					// Get surrounding context
					var start = Math.max(0, index - contextChars);
					var end = Math.min(text.length, index + searchText.length + contextChars);
					var contextText = text.substring(start, end);

					// Add ellipsis if truncated
					if (start > 0) contextText = "..." + contextText;
					if (end < text.length) contextText = contextText + "...";

					// Highlight the match
					var highlightStart = (start > 0 ? 3 : 0) + (index - start);
					var beforeMatch = contextText.substring(0, highlightStart);
					var match = contextText.substring(highlightStart, highlightStart + searchText.length);
					var afterMatch = contextText.substring(highlightStart + searchText.length);
					contextText = beforeMatch + "<b>" + match + "</b>" + afterMatch;

					// Calculate position in book
					var matchPosition = currentPos + index;
					var matchLocation = self.positionToLocation(matchPosition);

					results.push({
						text: contextText,
						location: matchLocation,
						position: matchPosition
					});

					index += searchText.length;
				}

				// Move to next chunk (with overlap)
				currentPos += chunkSize - 100;
				setTimeout(searchChunk, 0);
			});
		};

		// Start searching
		searchChunk();
	},

	/**
	 * Convert byte buffer to plain text (strip HTML)
	 */
	bytesToText: function(byteBuf) {
		var text = "";
		for (var i = 0; i < byteBuf.length; i++) {
			var c = byteBuf[i];
			if (c >= 32 && c < 127) {
				text += String.fromCharCode(c);
			} else if (c === 10 || c === 13) {
				text += " ";
			}
		}
		// Strip HTML tags
		text = text.replace(/<[^>]*>/g, " ");
		// Normalize whitespace
		text = text.replace(/\s+/g, " ");
		return text;
	},

	/**
	 * Get Table of Contents from HTMLBook bookmarks
	 * Returns array of {title, location, position} objects
	 */
	getToc: function() {
		if (!this.htmlBook || !this.htmlBook.bookmarks) {
			return [];
		}

		var tocItems = [];
		var bookmarks = this.htmlBook.bookmarks;

		for (var i = 0; i < bookmarks.length; i++) {
			var bm = bookmarks[i];
			if (bm && bm.label && bm.position !== undefined) {
				// Convert byte position to location (0-10000)
				var location = this.positionToLocation(bm.position);

				// Create a display title from the label
				// Labels are typically anchor ids like "chapter1", "part2_section3", etc.
				var title = this.formatBookmarkLabel(bm.label);

				tocItems.push({
					title: title,
					label: bm.label,
					location: location,
					position: bm.position
				});
			}
		}

		// Sort by position
		tocItems.sort(function(a, b) {
			return a.position - b.position;
		});

		// Filter to only include likely chapter markers (skip small anchors)
		// This is a heuristic - we keep entries that are spaced reasonably apart
		var filteredToc = [];
		var lastPosition = -10000;
		var minSpacing = Math.floor(this.totalLength / 100); // At least 1% apart

		for (var i = 0; i < tocItems.length; i++) {
			var item = tocItems[i];
			// Include if it's at the beginning, or spaced far enough from the last
			if (item.position < 1000 || (item.position - lastPosition) > minSpacing) {
				// Only include items with reasonable-looking labels
				if (this.isLikelyChapterLabel(item.label)) {
					filteredToc.push(item);
					lastPosition = item.position;
				}
			}
		}

		this.tocAvailable = filteredToc.length > 0;
		return filteredToc;
	},

	/**
	 * Format a bookmark label into a readable title
	 */
	formatBookmarkLabel: function(label) {
		if (!label) return "Unknown";

		// Common patterns to clean up
		var title = label
			.replace(/[-_]/g, ' ')           // Replace dashes/underscores with spaces
			.replace(/([a-z])([A-Z])/g, '$1 $2')  // Add space before capitals
			.replace(/([0-9]+)/g, ' $1 ')    // Add space around numbers
			.replace(/\s+/g, ' ')            // Normalize spaces
			.trim();

		// Capitalize first letter of each word
		title = title.replace(/\b\w/g, function(c) { return c.toUpperCase(); });

		// If it's too short or just a number, make it more descriptive
		if (title.length < 3 || /^[0-9\s]+$/.test(title)) {
			title = "Section " + label;
		}

		return title;
	},

	/**
	 * Check if a label is likely a chapter/section marker
	 */
	isLikelyChapterLabel: function(label) {
		if (!label) return false;

		var lowerLabel = label.toLowerCase();

		// Positive indicators - looks like a chapter marker
		var chapterPatterns = [
			/^ch(apter)?/,    // chapter, ch1, etc.
			/^part/,          // part1, part_2, etc.
			/^section/,       // section
			/^book/,          // book1, etc.
			/^calibre/,       // calibre-generated IDs
			/^id[0-9]/,       // id1, id2, etc.
			/^toc/,           // toc references
			/^[a-z]+[0-9]+$/, // word followed by number
			/^[0-9]+$/        // just a number
		];

		for (var i = 0; i < chapterPatterns.length; i++) {
			if (chapterPatterns[i].test(lowerLabel)) {
				return true;
			}
		}

		// If it has more than 5 characters and starts with a letter, include it
		if (label.length > 5 && /^[a-zA-Z]/.test(label)) {
			return true;
		}

		return false;
	},

	// ========================================
	// PAGE CACHE / PRELOADING
	// ========================================

	/**
	 * Invalidate any in-progress preload and clear the cache.
	 * Call on font/theme changes and location jumps.
	 */
	clearPageCache: function() {
		this.pageCache = null;
		this.preloadToken++;
		this.preloadActive = false;
	},

	/**
	 * Schedule background preloading of the next and previous pages.
	 * Uses a separate PageFitter instance so it never races with the user's pageFitter.
	 * Called automatically from displayPage() after each page is shown.
	 */
	schedulePreload: function() {
		if (!this.bookReady || !this.pageFitter || !this.preloaderFitter) return;

		this.preloadToken++;
		var token = this.preloadToken;
		var self = this;

		// Snapshot position now; delay slightly so the current page renders first
		var snapStart = this.pageFitter.currStart;
		var snapEnd = this.pageFitter.currEnd;

		setTimeout(function() {
			if (token !== self.preloadToken) return;
			// Sync preloaderFitter to current page position
			self.preloaderFitter.currStart = snapStart;
			self.preloaderFitter.currEnd = snapEnd;
			self.preloaderFitter.sanitizePosition = false;
			self.preloadNextPage(token, snapStart, snapEnd);
		}, 150);
	},

	/**
	 * Background-compute the next page using preloaderFitter.
	 * Skips blank pages (same logic as nextPageInternal).
	 * On completion, stores result in pageCache and kicks off preloadPrevPage.
	 */
	preloadNextPage: function(token, savedStart, savedEnd) {
		var self = this;
		var size = this.getScreenHeight();
		this.preloadActive = true;

		var tryNext = function(skipCount) {
			if (token !== self.preloadToken) {
				self.preloadActive = false;
				return;
			}
			self.fitNext(self.preloaderFitter, size, function(html) {
				if (token !== self.preloadToken) {
					self.preloadActive = false;
					return;
				}
				// Skip blank pages, same as nextPageInternal
				if (html !== null && self.isBlankPage(html) && skipCount < 5) {
					tryNext(skipCount + 1);
					return;
				}
				if (!self.pageCache) self.pageCache = {};
				self.pageCache.nextHtml  = html;  // null means end of book
				self.pageCache.nextStart = self.preloaderFitter.currStart;
				self.pageCache.nextEnd   = self.preloaderFitter.currEnd;
				self.preloadActive = false;

				// Now preload the previous page
				if (token === self.preloadToken) {
					// Reset preloaderFitter to the current page position before going backward
					self.preloaderFitter.currStart = savedStart;
					self.preloaderFitter.currEnd   = savedEnd;
					self.preloaderFitter.sanitizePosition = false;
					self.preloadPrevPage(token);
				}
			});
		};
		tryNext(0);
	},

	/**
	 * Background-compute the previous page using preloaderFitter.
	 * preloaderFitter must already be synced to the current page position before calling.
	 */
	preloadPrevPage: function(token) {
		var self = this;
		var size = this.getScreenHeight();
		this.preloadActive = true;

		this.fitPrev(this.preloaderFitter, size, function(html) {
			if (token !== self.preloadToken) {
				self.preloadActive = false;
				return;
			}
			if (!self.pageCache) self.pageCache = {};
			self.pageCache.prevHtml  = html;  // null means beginning of book
			self.pageCache.prevStart = self.preloaderFitter.currStart;
			self.pageCache.prevEnd   = self.preloaderFitter.currEnd;
			self.preloadActive = false;
		});
	},

	// ========================================
	// INTERNAL METHODS
	// ========================================

	/**
	 * Start fade-out animation for page turn
	 */
	startSlideAnimation: function(direction) {
		this.isAnimating = true;
		this.animationDirection = direction || "next";
		this.turnStyle = this.supportsPageFlip() ? "flip" : "fade";
		if (this.turnStyle === "flip") {
			// Leave the current page on screen while the next one is fitted;
			// the flip itself starts in displayPageWithAnimation.
			return;
		}
		var container = this.$.pageContainer.hasNode();
		if (container) {
			container.className = "epub-page-container page-turning";
		}
	},

	/**
	 * Reset animation state
	 */
	resetAnimation: function() {
		if (this._flip) this.finishFlip();
		this.isAnimating = false;
		var container = this.$.pageContainer.hasNode();
		if (container) {
			container.className = "epub-page-container";
		}
	},

	/**
	 * Display page with fade animation
	 */
	displayPageWithAnimation: function(html) {
		var self = this;
		if (this.turnStyle === "flip") {
			var container = this.$.pageContainer.hasNode();
			var oldHtml = container ? container.innerHTML : "";
			this.displayPage(html);
			if (!this.startFlip(oldHtml, html, this.animationDirection)) {
				this.isAnimating = false;
			}
			return;
		}
		// Wait for fade-out (80ms), then update content and fade in
		setTimeout(function() {
			self.displayPage(html);
			var container = self.$.pageContainer.hasNode();
			if (container) {
				container.className = "epub-page-container";
			}
			// Clear animation flag after fade-in
			setTimeout(function() {
				self.isAnimating = false;
			}, 90);
		}, 90);
	},

	// ========================================
	// PAGE CURL (PWA / Android / desktop)
	// ========================================
	//
	// The turning page is lifted by its bottom-right corner and dragged
	// across, folding back over itself.  Each frame:
	//   - the corner C moves along a shallow arc from the page's corner O to
	//     its mirror image across the spine (one page: the left edge);
	//   - the fold is the perpendicular bisector of O-C;
	//   - the part of the page past the fold is drawn reflected across it
	//     (the "flap"), squeezed toward the fold mid-turn so it reads as
	//     paper curving rather than a stiff panel;
	//   - gradient layers aligned to the fold paint the crease, the curl
	//     highlight and the cast shadow (not a canvas - see startFlip).
	// Going back plays the forward turn in reverse (from the previous page
	// to this one), so the page comes back from the left like a real book.
	//
	// Page content is copies of the page container (cloneNode keeps the
	// inline font/theme styles) clipped with clip-path polygons; the real
	// container already shows the NEW page, so position, events and preload
	// are exactly as with no animation.  The stage is removed at the end.
	//
	// Gated by supportsPageFlip(): not on webOS (old WebKit keeps the fade),
	// needs clip-path polygons, and respects reduced motion.

	FLIP_MS_SINGLE: 520,
	FLIP_MS_SPREAD: 650,

	supportsPageFlip: function() {
		if (this._flipCapable === undefined) {
			var ok = !window.PalmSystem && !!window.requestAnimationFrame &&
				!!window.CSS && typeof CSS.supports === "function";
			if (ok) {
				var poly = "polygon(0px 0px, 1px 0px, 0px 1px)";
				ok = CSS.supports("clip-path", poly) || CSS.supports("-webkit-clip-path", poly);
			}
			this._flipCapable = ok;
		}
		if (!this._flipCapable) return false;
		// Not cached: the user can change this while the app is open
		if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			return false;
		}
		return true;
	},

	/**
	 * A full-stage sheet of paper holding a copy of the page container at its
	 * real position, so its text lines up pixel-for-pixel with the page.
	 */
	_makeSheet: function(container, html, R, H) {
		var sheet = document.createElement("div");
		sheet.className = "epub-flip-sheet";
		sheet.style.width = R + "px";
		sheet.style.height = H + "px";
		sheet.style.backgroundColor = this.pageBgColor || "#FFFFFF";

		var copy = container.cloneNode(false);
		copy.removeAttribute("id");
		copy.className = "epub-page-container";
		copy.style.left  = container.offsetLeft + "px";
		copy.style.right = "auto";
		copy.style.width = container.offsetWidth + "px";
		copy.style.webkitTransition = "none";
		copy.style.transition = "none";
		copy.innerHTML = html;
		sheet.appendChild(copy);
		return sheet;
	},

	startFlip: function(oldHtml, newHtml, direction) {
		var root = this.hasNode();
		var container = this.$.pageContainer.hasNode();
		if (!root || !container || root.offsetWidth <= 0 || root.offsetHeight <= 0) return false;

		var R = root.offsetWidth, H = root.offsetHeight;
		var spread = this.twoPage;
		var forward = direction !== "prev";
		var self = this;

		// The turn always goes X -> Y; backward is the same turn from the
		// previous page (new) to this one (old), played in reverse.
		var X = forward ? oldHtml : newHtml;
		var Y = forward ? newHtml : oldHtml;

		// Turning page region [px, px+w] x [0, H].  Two-page: the right half,
		// hinged at the spine (renderer centre); one page: the whole page,
		// hinged at the left edge.
		var S = spread ? R / 2 : 0;
		var px = S, w = R - S;

		var stage = document.createElement("div");
		stage.className = "epub-flip-stage";

		// Beneath: the destination page(s)...
		stage.appendChild(this._makeSheet(container, Y, R, H));
		// ...but in two-page mode the left half shows X's left page until
		// the flap lands on it.
		if (spread) {
			var underLeft = this._makeSheet(container, X, R, H);
			this._setClip(underLeft, [{x: 0, y: 0}, {x: S, y: 0}, {x: S, y: H}, {x: 0, y: H}]);
			stage.appendChild(underLeft);
		}
		// The front of the turning page, clipped to the part not yet folded.
		var front = this._makeSheet(container, X, R, H);
		stage.appendChild(front);

		// The flap: the back of the turning page.  Two-page: it is the next
		// left page (Y's left half).  One page: a ghost of the page's own
		// text showing through the paper, mirrored.
		var flap = document.createElement("div");
		flap.className = "epub-flip-flap";
		flap.style.width = R + "px";
		flap.style.height = H + "px";
		if (spread) {
			flap.appendChild(this._makeSheet(container, Y, R, H));
		} else {
			flap.appendChild(this._makeSheet(container, X, R, H));
			var ghost = document.createElement("div");
			ghost.className = "epub-flip-ghost";
			ghost.style.backgroundColor = this.pageBgColor || "#FFFFFF";
			flap.appendChild(ghost);
		}
		stage.appendChild(flap);

		// Shading layers (crease/curl highlight on the flap, the shadow cast
		// on the page being uncovered).  Plain divs with CSS gradients, laid
		// out in the fold's own coordinates - NOT a canvas: Android WebView
		// left stale canvas frames on screen (bands of old shadows).
		var castShade = document.createElement("div");
		castShade.className = "epub-flip-shade";
		stage.appendChild(castShade);
		var flapShade = document.createElement("div");
		flapShade.className = "epub-flip-shade";
		stage.appendChild(flapShade);

		root.appendChild(stage);

		var geo = {R: R, H: H, S: S, px: px, w: w, spread: spread,
		           lift: H * (spread ? 0.12 : 0.16)};
		var parts = {front: front, flap: flap, castShade: castShade, flapShade: flapShade};

		var ms = spread ? this.FLIP_MS_SPREAD : this.FLIP_MS_SINGLE;
		var ease = function(p) {   // ease-in-out cubic
			return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
		};
		var flip = {stage: stage, raf: 0};
		this._flip = flip;

		// Draw the first frame now, so the page never flashes to the new one
		this._renderCurl(geo, parts, forward ? 0 : 1);

		var t0 = null;
		var frame = function(ts) {
			if (self._flip !== flip) return;
			if (t0 === null) t0 = ts;
			var p = Math.min(1, (ts - t0) / ms);
			var e = ease(p);
			self._renderCurl(geo, parts, forward ? e : 1 - e);
			if (p < 1) {
				flip.raf = window.requestAnimationFrame(frame);
			} else {
				self.finishFlip();
			}
		};
		flip.raf = window.requestAnimationFrame(frame);
		return true;
	},

	_setClip: function(el, pts) {
		var s;
		if (!pts || pts.length < 3) {
			s = "polygon(0px 0px, 0px 0px, 0px 0px)";
		} else {
			var a = [];
			for (var i = 0; i < pts.length; i++) {
				a.push(pts[i].x.toFixed(1) + "px " + pts[i].y.toFixed(1) + "px");
			}
			s = "polygon(" + a.join(", ") + ")";
		}
		el.style.webkitClipPath = s;
		el.style.clipPath = s;
	},

	// Clip a convex polygon to the half-plane side(p) >= 0 (Sutherland-Hodgman)
	_clipPoly: function(pts, side) {
		var out = [];
		for (var i = 0; i < pts.length; i++) {
			var a = pts[i], b = pts[(i + 1) % pts.length];
			var sa = side(a), sb = side(b);
			if (sa >= 0) out.push(a);
			if ((sa >= 0) !== (sb >= 0)) {
				var t = sa / (sa - sb);
				out.push({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
			}
		}
		return out;
	},

	// Affine maps as [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f
	_apply: function(m, p) {
		return {x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5]};
	},
	_compose: function(m2, m1) {   // m2 after m1
		return [
			m2[0] * m1[0] + m2[2] * m1[1],
			m2[1] * m1[0] + m2[3] * m1[1],
			m2[0] * m1[2] + m2[2] * m1[3],
			m2[1] * m1[2] + m2[3] * m1[3],
			m2[0] * m1[4] + m2[2] * m1[5] + m2[4],
			m2[1] * m1[4] + m2[3] * m1[5] + m2[5]
		];
	},

	/**
	 * Lay out one frame of the turn at progress e (0 = flat, 1 = turned).
	 */
	_renderCurl: function(g, parts, e) {
		var R = g.R, H = g.H;
		var page = [{x: g.px, y: 0}, {x: g.px + g.w, y: 0}, {x: g.px + g.w, y: H}, {x: g.px, y: H}];

		var O = {x: g.px + g.w, y: H};
		var C = {x: O.x - 2 * g.w * e, y: H - g.lift * Math.sin(Math.PI * e)};
		var dx = C.x - O.x, dy = C.y - O.y;
		var len = Math.sqrt(dx * dx + dy * dy);
		if (len < 0.5) {
			this._setClip(parts.front, page);
			this._setClip(parts.flap, null);
			this._setClip(parts.castShade, null);
			this._setClip(parts.flapShade, null);
			return;
		}
		var n = {x: dx / len, y: dy / len};          // points from O toward C
		var M = {x: (O.x + C.x) / 2, y: (O.y + C.y) / 2};   // on the fold
		var side = function(p) { return (p.x - M.x) * n.x + (p.y - M.y) * n.y; };

		var frontPoly = this._clipPoly(page, side);                                   // not yet folded
		var lifted = this._clipPoly(page, function(p) { return -side(p); });          // folded part, flat position

		// Fold reflection, then squeeze toward the fold mid-turn (the curl)
		var mn = M.x * n.x + M.y * n.y;
		var squeeze = 1 - (g.spread ? 0.22 : 0.28) * Math.sin(Math.PI * e);
		var k = 1 + squeeze;   // linear part: I - k n n^T
		var fold = [1 - k * n.x * n.x, -k * n.x * n.y, -k * n.x * n.y, 1 - k * n.y * n.y,
		            k * mn * n.x, k * mn * n.y];
		var flapScreen = [];
		for (var i = 0; i < lifted.length; i++) flapScreen.push(this._apply(fold, lifted[i]));

		this._setClip(parts.front, frontPoly);

		// The flap element: two-page shows Y's left page, which in the flat
		// (unturned) position is its mirror across the spine.
		var m = fold, local = lifted;
		if (g.spread) {
			var spine = [-1, 0, 0, 1, 2 * g.S, 0];
			m = this._compose(fold, spine);
			local = [];
			for (var j = 0; j < lifted.length; j++) local.push(this._apply(spine, lifted[j]));
		}
		this._setTransform(parts.flap, "matrix(" + m.map(function(v) { return v.toFixed(5); }).join(",") + ")");
		this._setClip(parts.flap, local);

		// Shading, in fold coordinates: u = distance along n (negative on the
		// uncovered side, positive under the flap), v = along the fold.
		var depth = 1;
		for (var f = 0; f < flapScreen.length; f++) depth = Math.max(depth, side(flapScreen[f]));
		var sh = Math.min(70, 12 + len * 0.18);
		// ...fading out as the page lands, so it doesn't pop off at the end
		var castAlpha = (0.38 * Math.min(1, (1 - e) * 4)).toFixed(3);

		// Shadow the curl casts on the page being uncovered
		this._placeShade(parts.castShade, n, M, -sh, sh, R + H, lifted,
			"linear-gradient(to right, rgba(0,0,0,0) 0px, rgba(0,0,0," + castAlpha + ") " + sh.toFixed(1) + "px)");
		// The curl: dark crease at the fold, a highlight where the paper
		// rolls over, easing off toward the flap's edge
		this._placeShade(parts.flapShade, n, M, 0, depth, R + H, flapScreen,
			"linear-gradient(to right, rgba(0,0,0,0.30) 0%, rgba(0,0,0,0.06) 7%, " +
			"rgba(255,255,255,0.30) 22%, rgba(255,255,255,0.06) 55%, rgba(0,0,0,0.16) 100%)");
	},

	_setTransform: function(el, tf) {
		el.style.webkitTransform = tf;
		el.style.transform = tf;
	},

	/**
	 * Lay a shading div over u in [u0, u0+width] (all of v) in fold
	 * coordinates, clipped to the screen polygon `poly`.
	 */
	_placeShade: function(el, n, M, u0, width, V, poly, background) {
		if (!poly || poly.length < 3 || width <= 0) {
			this._setClip(el, null);
			return;
		}
		el.style.width = width.toFixed(1) + "px";
		el.style.height = (2 * V) + "px";
		el.style.background = background;
		this._setTransform(el,
			"matrix(" + [n.x, n.y, -n.y, n.x, M.x, M.y].map(function(v) { return v.toFixed(5); }).join(",") + ")" +
			" translate(" + u0.toFixed(1) + "px," + (-V) + "px)");
		// Screen polygon -> this element's own coordinates
		var pts = [];
		for (var i = 0; i < poly.length; i++) {
			var qx = poly[i].x - M.x, qy = poly[i].y - M.y;
			pts.push({x: qx * n.x + qy * n.y - u0, y: -qx * n.y + qy * n.x + V});
		}
		this._setClip(el, pts);
	},

	/**
	 * Remove the curl overlay immediately (end of animation, interrupted by
	 * another tap, or the page being replaced).
	 */
	finishFlip: function() {
		var flip = this._flip;
		this._flip = null;
		this.isAnimating = false;
		if (!flip) return;
		if (flip.raf) window.cancelAnimationFrame(flip.raf);
		if (flip.stage.parentNode) flip.stage.parentNode.removeChild(flip.stage);
	},

	/**
	 * Display rendered HTML content
	 */
	displayPage: function(html) {
		// Anything that replaces the page (a jump, a refresh) ends a flip in progress
		if (this._flip) this.finishFlip();

		// Update current position from pageFitter
		this.currentStart = this.pageFitter.currStart;
		this.currentEnd = this.pageFitter.currEnd;

		// Render the HTML content
		var container = this.$.pageContainer.hasNode();
		if (container) {
			container.innerHTML = html;
		}

		// Calculate location info in KRF format: "StartLoc-EndLoc#Percent%#StartPos-EndPos"
		var startLoc = this.positionToLocation(this.currentStart);
		var endLoc = this.positionToLocation(this.currentEnd);
		var percent = Math.floor((this.currentStart / this.totalLength) * 100);

		var locationInfo = startLoc + "-" + endLoc + "#" + percent + "%#" + this.currentStart + "-" + this.currentEnd;

		// Fire the refresh page event
		this.doDoRefreshPage(locationInfo, this.tocAvailable ? "true" : "false");

		// Update history back button state
		this.doEnableBackButton(this.navigationHistory.length > 0 ? "true" : "false");

		// Start preloading adjacent pages in the background
		this.schedulePreload();
	},

	/**
	 * Convert byte position to location (0-10000 scale)
	 */
	positionToLocation: function(position) {
		if (this.totalLength <= 0) return 0;
		return Math.floor((position / this.totalLength) * 10000);
	},

	/**
	 * Convert location (0-10000) to byte position
	 */
	locationToPosition: function(location) {
		return Math.floor((location / 10000) * this.totalLength);
	},

	/**
	 * Get available screen height for content
	 * Use the actual pageContainer height for accurate page calculation
	 */
	getScreenHeight: function() {
		var container = this.$.pageContainer.hasNode();
		if (container && container.offsetHeight > 0) {
			// Use actual container height
			return container.offsetHeight;
		}
		// Fallback: calculate from window height minus padding and toolbar space
		var fallback = window.innerHeight - 160;
		return fallback;
	},

	/**
	 * Apply current theme colors
	 */
	applyTheme: function() {
		var container       = this.$.pageContainer.hasNode();
		var offscreen       = this.$.offscreen.hasNode();
		var preloadOffscreen = this.$.preloadOffscreen.hasNode();

		var bgColor, textColor;
		switch (this.themeColor) {
			case 0: // White
				bgColor = "#FFFFFF";
				textColor = "#000000";
				break;
			case 1: // Sepia
				bgColor = "#E5DBC6";
				textColor = "#5B4636";
				break;
			case 2: // Black (night mode)
				bgColor = "#353535";
				textColor = "#CCCCCC";
				break;
			default:
				bgColor = "#FFFFFF";
				textColor = "#000000";
		}
		this.pageBgColor = bgColor;   // paper colour for page-flip leaves

		var applyColors = function(el) {
			if (el) {
				el.style.backgroundColor = bgColor;
				el.style.color = textColor;
			}
		};
		applyColors(container);
		applyColors(offscreen);
		applyColors(preloadOffscreen);
	},

	/**
	 * Apply current font settings
	 */
	applyFont: function() {
		var container        = this.$.pageContainer.hasNode();
		var offscreen        = this.$.offscreen.hasNode();
		var preloadOffscreen = this.$.preloadOffscreen.hasNode();

		var fontFamily = this.fontType === 0 ? "Georgia, serif" : "Verdana, sans-serif";
		var fontSize = this.fontSize + "px";
		var lineHeight = (this.fontSize * 1.5) + "px";

		var applyStyles = function(el) {
			if (el) {
				el.style.fontFamily = fontFamily;
				el.style.fontSize = fontSize;
				el.style.lineHeight = lineHeight;
			}
		};

		applyStyles(container);
		applyStyles(offscreen);
		applyStyles(preloadOffscreen);
	},

	/**
	 * Get book metadata
	 */
	getMetadata: function() {
		if (this.epubReader) {
			return this.epubReader.getMetadata();
		}
		return null;
	},

	/**
	 * Get current reading position as percentage (0-100)
	 */
	getReadingProgress: function() {
		if (this.totalLength <= 0) return 0;
		return Math.floor((this.currentStart / this.totalLength) * 100);
	},

	/**
	 * Clean up resources
	 */
	destroy: function() {
		this.clearPageCache();
		this.epubReader = null;
		this.htmlBook = null;
		this.pageFitter = null;
		this.preloaderFitter = null;
		this.inherited(arguments);
	}
});
