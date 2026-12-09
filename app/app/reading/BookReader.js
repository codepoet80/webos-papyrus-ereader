/**
 * ereader.BookReader - Book reader view
 *
 * Simplified version that removes MojoDB and Amazon dependencies.
 */
enyo.kind({
	name: "ereader.BookReader",
	kind: "Control",
	events: {
		onLibrarySelected: "",
		onSlideOutSelected: "",
		onSearchQueried: "",
		onReaderReady: "",
		onLocalPositionUpdated: ""
	},
	className: "book-reader-main white",
	components: [
		// Volume keys service for page turning with hardware buttons (optional feature)
		{name: "volumeKeysService", kind: "PalmService",
		 service: "palm://com.palm.keys/audio/", method: "status",
		 subscribe: true, onSuccess: "handleVolumeKey", onFailure: "handleVolumeKeyError"},

		{name: "emailService", kind: "PalmService", service: "palm://com.palm.applicationManager/", method: "launch"},

		// Claude Chat hand-off (optional, gated by the "Discuss with Claude" setting).
		{name: "claudeService", kind: "PalmService", service: "palm://com.palm.applicationManager/", method: "launch"},
		{name: "claudeListApps", kind: "PalmService", service: "palm://com.palm.applicationManager/", method: "listApps", onResponse: "handleClaudeListApps"},

		{name: "top_row", kind: "ereader.top_row", className: "top-row-controls", onPageManipulation: "doPageManipulation", onLibrarySelected: "handleLibrarySelected", onSearchQueried: "handleSearchQueried", onBrightnessChanged: "handleBrightnessChanged", showing: false, onTypeSelection: "handleTypeSelection", onFontSizeChanged: "handleFontSizeChanged", onReaderThemeChanged: "handleReaderThemeChanged", onclick: "setHideOnceOne", onSearchBoxCollapsed: "setHideOnceTwo"},
		{kind: "ereader.reading.DogEarButton", name: "readerDogear", onclick: "handleDogear", className: "reader-dogear", showing: false},
		{name: "body", kind: "ereader.body", onmousedown: "handleMouseDown", style: "position: absolute; top: 0px; left: 0px; z-index: 50; width: 100%; height: 100%;", onTocAvailableChanged: "handleTocAvailableChanged", onPluginReady: "handlePluginReady", onBookmarkUpdated: "updateBookmarks", onLocationChanged: "handleLocationChanged", onShowOverlays: "showOverlays", onPluginStarted: "handlePluginStarted", onNotesShowingChanged: "handleNoteShowingChanged", onEndOfBook: "handleEndOfBook"},
		{name: "bottom_row", kind: "ereader.bottom_row", className: "bottom-row-controls", onSlideOutSelected: "handleSlideOutSelected", onclick: "setHideOnceOne", showing: false, onLocationSelected: "handleLocationSelected", onTOCSelected: "handleTOCSelected", onPreviousLocationSelected: "handlePrevLocSelected", onSharePage: "handleSharePage", onDefineModeToggle: "handleDefineModeToggle", onDiscussInClaude: "handleDiscussInClaude"},
		{name: "dimCover", className: "dimCover", onclick: "handleDismissSlideout", showing: false},
		{name: "loadingPopup", kind: "Popup", className: "spinner-popup", lazy: false, scrim: true, modal: true, components: [
			{kind: "VFlexBox", align: "center", components: [
				{kind: "Spinner", showing: true},
				{name: "loadingText", content: "Loading book...", style: "color: white; margin-top: 10px;"}
			]}
		]},
		{name: "definitionPopup", kind: "ereader.reading.DefinitionPopup", lazy: false, onClosed: "handleDefinitionClosed"}
	],

	pluginReady: false,
	pluginStarted: false,
	bookData: null,
	volumeKeysActive: false,
	defineMode: false,
	claudeInstalled: false,   // set by handleClaudeListApps (webOS only)

	destroy: function() {
		if (this._onKeyDown) {
			window.removeEventListener('keydown', this._onKeyDown);
		}
		if (this._onResize) {
			window.removeEventListener('resize', this._onResize);
		}
		if (this._resizeTimer) {
			clearTimeout(this._resizeTimer);
		}
		this.inherited(arguments);
	},

	create: function() {
		this.inherited(arguments);
		var self = this;
		var _lastResizeWidth = window.innerWidth;
		this._onResize = function() {
			// On Android Chrome, the URL bar show/hide fires a resize event that
			// changes only window.innerHeight (by ~56px).  Re-paginating in that
			// case causes the book to briefly reflow and the layout to jump.
			// Only re-paginate when the viewport WIDTH changes (true orientation
			// change or window resize on desktop).
			var newWidth = window.innerWidth;
			if (newWidth === _lastResizeWidth) return;
			_lastResizeWidth = newWidth;

			clearTimeout(self._resizeTimer);
			self._resizeTimer = setTimeout(function() {
				if (self.pluginReady) {
					self.$.body.handleWindowRotated();
				}
			}, 500);
		};
		window.addEventListener('resize', this._onResize);
		this._onKeyDown = function(e) {
			if (!self.pluginReady) return;
			var tag = (e.target || {}).tagName;
			if (tag === 'INPUT' || tag === 'TEXTAREA') return;
			var key = e.key;
			if (key === 'ArrowRight' || key === 'ArrowDown' || key === 'PageDown' || key === ' ') {
				e.preventDefault();
				if (self.overlaysShowing) self.hideOverlays();
				self.$.body.nextPage();
			} else if (key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp') {
				e.preventDefault();
				if (self.overlaysShowing) self.hideOverlays();
				self.$.body.previousPage();
			}
		};
		window.addEventListener('keydown', this._onKeyDown);
	},

	// ========================================
	// VOLUME KEY HANDLING FOR PAGE TURNING
	// ========================================

	/**
	 * Check if volume key page turning is enabled in settings.
	 */
	isVolumeKeyPageTurnEnabled: function() {
		try {
			var settings = JSON.parse(localStorage.getItem("ereader_settings") || "{}");
			return settings.volumeKeyPageTurn === true;
		} catch (e) {
			return false;
		}
	},

	isKeepScreenOnEnabled: function() {
		try {
			var settings = JSON.parse(localStorage.getItem("ereader_settings") || "{}");
			return settings.keepScreenOnReading === true;
		} catch (e) {
			return false;
		}
	},

	applyScreenTimeout: function(keepOn) {
		enyo.windows.setWindowProperties(window, {blockScreenTimeout: keepOn});
	},

	/**
	 * Start listening for volume key events.
	 * Called when book is ready for reading, only if feature is enabled.
	 */
	startVolumeKeyListener: function() {
		// Check if feature is enabled in settings
		if (!this.isVolumeKeyPageTurnEnabled()) {
			return;
		}

		if (this.volumeKeysActive) {
			return;
		}

		try {
			this.$.volumeKeysService.call({subscribe: true});
			this.volumeKeysActive = true;
		} catch (e) {
			console.error("BookReader: Failed to start volume key listener: " + e);
		}
	},

	/**
	 * Stop listening for volume key events.
	 * Called when leaving reader view.
	 */
	stopVolumeKeyListener: function() {
		if (!this.volumeKeysActive) {
			return;
		}

		try {
			this.$.volumeKeysService.cancel();
			this.volumeKeysActive = false;
		} catch (e) {
			console.error("BookReader: Failed to stop volume key listener: " + e);
		}
	},

	/**
	 * Handle errors from volume key service.
	 */
	handleVolumeKeyError: function(inSender, inError) {
		console.error("BookReader: Volume key service error: " + JSON.stringify(inError));
		this.volumeKeysActive = false;
	},

	/**
	 * Handle volume key events from palm://com.palm.keys/audio service.
	 * Volume Up = Next Page, Volume Down = Previous Page
	 */
	handleVolumeKey: function(inSender, inResponse) {
		if (!this.pluginReady) {
			return;
		}

		// The service returns: {key: "volume_up"|"volume_down", state: "down"|"up"}
		var key = inResponse.key;
		var state = inResponse.state;

		// Only respond to key down events (not key up)
		if (state !== "down") {
			return;
		}

		// Hide overlays if showing before turning page
		if (this.overlaysShowing) {
			this.hideOverlays();
		}

		if (key === "volume_up") {
			this.$.body.nextPage();
		} else if (key === "volume_down") {
			this.$.body.previousPage();
		}
	},

	doPageManipulation: function(inSender, action) {
		this.$.body.doChangePage(action);
	},

	handleSearchQueried: function(inSender, searchText) {
		this.doSearchQueried(searchText);
	},

	handleSlideOutSelected: function(inSender, show) {
		this.doSlideOutSelected(show);
	},

	handleDismissSlideout: function() {
		this.owner.handleSlideoutDismissal();
	},

	handleLibrarySelected: function() {
		this.log("BookReader: handleLibrarySelected called");

		// Stop listening for volume key events
		this.stopVolumeKeyListener();

		// Clear Define mode so it never persists back into the library / next book
		this.setDefineMode(false);

		// Always restore screen timeout when leaving the reader
		this.applyScreenTimeout(false);

		if (this.pluginReady) {
			this.saveReadingPosition();
		}
		this.pluginStarted = false;
		this.pluginReady = false;
		this.$.readerDogear.hide();
		this.$.readerDogear.toggle(false);
		this.$.body.closePopups();
		this.$.body.clearNotes();
		this.log("BookReader: firing doLibrarySelected");
		this.doLibrarySelected();
	},

	openBook: function(bookData) {
		this.log(JSON.stringify(bookData));
		this.bookData = bookData;

		// Show loading spinner (reset message in case a previous book changed it)
		if (this.$.loadingText) {
			this.$.loadingText.setContent("Loading book...");
		}
		this.$.loadingPopup.openAtCenter();

		this.$.top_row.$.bookTitle.setContent(bookData.title);
		this.$.bottom_row.setTotalLocations(bookData.locationsTotal || 10000);
		this.$.bottom_row.setLocationInfo(bookData.locationsCompleted || 0);
		this.$.bottom_row.setShowing(false);
		this.$.top_row.setShowing(false);
		this.$.body.currentBook = bookData;
		this.disableHistoryBack();

		// Initialize the book in the body component
		this.$.body.initializeWithBook(bookData);
	},

	handlePluginReady: function() {
		this.log();
		// Hide loading spinner
		this.$.loadingPopup.close();

		this.pluginReady = true;
		this.overlaysShowing = false;
		this.showOverlays();
		this.doReaderReady();

		// Start listening for volume key events for page turning
		this.startVolumeKeyListener();

		// Apply the user's screen timeout preference now that reading is active
		this.applyScreenTimeout(this.isKeepScreenOnEnabled());

		// Pull remote reading position; jump to it if it's further along
		this.syncPullPosition();

		// Detect the Claude Chat app so the optional "Discuss in Claude..." menu
		// item can be shown (only when both installed and the setting is on).
		this.detectClaudeApp();
	},

	syncPullPosition: function() {
		if (!this.bookData) return;
		var self = this;
		var localPos = this.bookData.locationsCompleted || 0;
		this.log("Sync: auto-pull on book open, local position=" + localPos);
		PapyrusSyncManager.pullPosition(this.bookData.title, this.bookData.author, this.bookData.epubIdentifier || null, function(remote) {
			if (!remote || typeof remote.position !== 'number') {
				self.log("Sync: auto-pull got no data, staying at local position");
				return;
			}
			self.log("Sync: auto-pull remote position=" + remote.position + " local=" + localPos);
			if (remote.position > localPos) {
				self.log("Sync: jumping to remote position " + remote.position);
				self.$.body.goToLocation(remote.position);
				enyo.windows.addBannerMessage("Sync: resumed at " + Math.round(remote.position / 100) + "%", "{}", "icon.png");
			} else if (localPos > remote.position) {
				// Local is ahead of the server — typically because an earlier push
				// failed (e.g. the app was swiped away with no connectivity).  Push
				// the local high-water mark up so the server catches up now that we
				// are online, instead of leaving it stale for other devices.
				self.log("Sync: local position " + localPos + " is ahead of remote " + remote.position + " — pushing up");
				PapyrusSyncManager.pushPosition(self.bookData.title, self.bookData.author, self.bookData.epubIdentifier || null, localPos, self.getBookmarksForSync());
				enyo.windows.addBannerMessage("Sync: position is up to date", "{}", "icon.png");
			} else {
				self.log("Sync: local position is current, no jump needed");
				enyo.windows.addBannerMessage("Sync: position is up to date", "{}", "icon.png");
			}
			if (remote.bookmarks && remote.bookmarks.length > 0) {
				self.log("Sync: merging " + remote.bookmarks.length + " remote bookmark(s)");
				self.mergeRemoteBookmarks(remote.bookmarks);
			}
		});
	},

	getBookmarksForSync: function() {
		try {
			var all = JSON.parse(localStorage.getItem("ereader_annotations") || "[]");
			return all
				.filter(function(a) {
					return a.contentIdentifier === this.bookData.asin &&
					       a.annotationType === "Bookmark" &&
					       a.isDeleted !== "1";
				}.bind(this))
				.map(function(a) {
					return {
						annotationId: a.annotationId,
						nearestLocation: a.nearestLocation,
						sentenceText: a.sentenceText || "",
						start: a.start
					};
				});
		} catch(e) {
			return [];
		}
	},

	mergeRemoteBookmarks: function(remoteBookmarks) {
		try {
			var all = JSON.parse(localStorage.getItem("ereader_annotations") || "[]");
			var existingIds = {};
			all.forEach(function(a) { existingIds[a.annotationId] = true; });

			var added = 0;
			var asin = this.bookData.asin;
			remoteBookmarks.forEach(function(rb) {
				if (!existingIds[rb.annotationId]) {
					all.push({
						annotationId: rb.annotationId,
						annotationType: "Bookmark",
						contentIdentifier: asin,
						nearestLocation: rb.nearestLocation || 0,
						sentenceText: rb.sentenceText || "",
						start: rb.start || rb.nearestLocation || 0,
						end: rb.start || rb.nearestLocation || 0,
						pagePosition: 0,
						isDeleted: "0"
					});
					added++;
				}
			});

			if (added > 0) {
				localStorage.setItem("ereader_annotations", JSON.stringify(all));
				this.log("Sync: merged " + added + " remote bookmark(s)");
				// Refresh body's annotation cache and re-check the current page
				// so the dog-ear reflects any bookmarks on the current page
				this.$.body.loadAnnotationsFromStorage();
				this.$.body.findPageAnnotations();
			}
		} catch(e) {
			this.log("BookReader: Error merging remote bookmarks: " + e);
		}
	},

	handlePluginStarted: function() {
		this.pluginStarted = true;
		// Book data is loaded; PageFitter is now laying out the first page.
		// Update the spinner so the user knows something is happening.
		if (this.$.loadingText) {
			this.$.loadingText.setContent("Rendering page...");
		}
	},

	handleTocAvailableChanged: function(inSender, available) {
		this.$.bottom_row.setTocAvailable(available);
	},

	handleLocationChanged: function(inSender, locStart, locEnd, totalLoc, posStart, posEnd) {
		this.currentLocStart = locStart;
		this.currentLocEnd = locEnd;
		this.currentPosStart = posStart;
		this.currentPosEnd = posEnd;

		this.$.bottom_row.setLocationInfo(locStart);
		this.doLocalPositionUpdated(locStart);
	},

	showOverlays: function(inSender, hideOnce) {
		if (!this.pluginReady) return;

		if (this.overlaysShowing && !hideOnce) {
			this.hideOverlays();
		} else if (!this.hideOnce) {
			this.overlaysShowing = true;
			this.$.top_row.show();
			this.$.bottom_row.show();
			this.$.readerDogear.show();
			this.$.body.overlayStateChange("showing");
		}
		this.hideOnce = false;
		// Keep the Claude menu item in sync with the current setting each time the
		// toolbar appears (the user may have toggled it since the book opened).
		this.updateClaudeMenuAvailability();
	},

	hideOverlays: function() {
		this.overlaysShowing = false;
		this.$.top_row.hide();
		this.$.bottom_row.hide();
		this.$.readerDogear.hide();
		this.$.body.overlayStateChange("hidden");
	},

	setHideOnceOne: function() {
		this.hideOnce = true;
	},

	setHideOnceTwo: function() {
		this.hideOnce = true;
		this.showOverlays();
	},

	handleDogear: function() {
		this.$.body.toggleBookmark();
	},

	updateBookmarks: function(inSender, hasBookmark) {
		this.$.readerDogear.toggle(hasBookmark);
	},

	handleLocationSelected: function(inSender, location) {
		this.$.body.goToLocation(location);
	},

	handleTOCSelected: function() {
		this.$.body.goToTableOfContents();
	},

	handlePrevLocSelected: function() {
		this.$.body.historyBack();
	},

	handleTypeSelection: function(inSender, type) {
		this.$.body.setFontType(type);
		this.saveFontSetting("currentFontType", type);
	},

	handleFontSizeChanged: function(inSender, size) {
		this.$.body.setFontSize(size);
		this.saveFontSetting("currentFontSize", size);
	},

	handleReaderThemeChanged: function(inSender, theme) {
		this.$.body.setThemeColor(theme);
		this.saveFontSetting("currentTheme", theme);
		this.updateThemeClass(theme);
	},

	updateThemeClass: function(theme) {
		this.removeClass("white");
		this.removeClass("sepia");
		this.removeClass("black");

		var themeClass = "white";
		if (theme === 1) themeClass = "sepia";
		else if (theme === 2) themeClass = "black";

		this.addClass(themeClass);
		this.$.body.changeCSSClassesTo(themeClass);
		this.$.bottom_row.changeCSSClassesTo(themeClass);
		this.$.top_row.changeCSSClassesTo(themeClass);
		this.$.definitionPopup.changeCSSClassesTo(themeClass);
	},

	handleBrightnessChanged: function(inSender, brightness) {
		// Brightness control via webOS display service
		this.log("Brightness: " + brightness);
	},

	saveFontSetting: function(key, value) {
		try {
			var settings = JSON.parse(localStorage.getItem("ereader_settings") || "{}");
			settings[key] = value;
			localStorage.setItem("ereader_settings", JSON.stringify(settings));
		} catch (e) {}
		// Theme/font are in SYNCED_SETTINGS — without this push, the next
		// app launch's automatic pullSettings() overwrites this change with
		// whatever was last pushed from the Settings popup (see fix #31).
		PapyrusSyncManager.pushSettings();
	},

	saveReadingPosition: function() {
		if (!this.bookData || this.currentLocStart === undefined) return;
		// Only advance the furthest-read position — never move it backward.
		// Jumping to a search result or TOC entry at an earlier page must not
		// overwrite progress the user has already made.
		var prev = this.bookData.locationsCompleted || 0;
		if (this.currentLocStart <= prev) return;

		this.bookData.locationsCompleted = this.currentLocStart;
		try {
			var libraryJson = localStorage.getItem("ereader_library");
			var library = libraryJson ? JSON.parse(libraryJson) : [];
			for (var i = 0; i < library.length; i++) {
				if (library[i].asin === this.bookData.asin) {
					library[i].locationsCompleted = this.currentLocStart;
					library[i].lastAccessed = Date.now();
					break;
				}
			}
			localStorage.setItem("ereader_library", JSON.stringify(library));
		} catch (e) {}

		PapyrusSyncManager.pushPosition(this.bookData.title, this.bookData.author, this.bookData.epubIdentifier || null, this.currentLocStart, this.getBookmarksForSync());
	},

	handleMouseDown: function(inSender, inEvent) {
		// On Chrome 56+ and iOS Safari 15.4+ the touchstart listener is passive
		// so iphoneGesture's preventDefault() is a no-op.  The browser therefore
		// fires native (isTrusted) mousedown events in addition to Enyo's synthetic
		// ones, causing this handler to run twice — once to show overlays, once to
		// immediately hide them.  Primary fix: skip native events that arrive within
		// 500 ms of iphoneGesture's last touchend synthesis.  Fallback debounce
		// (300 ms) catches any edge-case duplicates that slip past the isTrusted
		// check (e.g. desktop browsers that mix touch and mouse).
		if (inEvent && inEvent.isTrusted && typeof enyo !== 'undefined' && enyo.iphoneGesture && enyo.iphoneGesture._lastSyntheticTime && (Date.now() - enyo.iphoneGesture._lastSyntheticTime < 500)) {
			return;
		}
		var now = Date.now();
		if (this._lastMouseDownTime !== undefined && (now - this._lastMouseDownTime) < 300) {
			return;
		}
		this._lastMouseDownTime = now;

		// Define mode: interpret this tap as a word selection for dictionary
		// look-up, not a page turn.  Bypasses the zone logic (and the edge
		// dead-zone) entirely.  Runs after the isTrusted/debounce guards so we
		// only ever process one tap.
		if (this.defineMode) {
			this.handleDefineTap(inEvent);
			return;
		}

		// Handle touch/click for page turning
		// Tap zones: left 30% = prev, right 30% = next, center 40% = overlays
		var x = inEvent.pageX || inEvent.clientX;
		var width = window.innerWidth;

		// On PWA/browser (not webOS), leave a 20 px dead zone at each physical edge
		// so OS swipe-from-edge gestures (iOS back swipe, Android edge navigation)
		// are not accidentally interpreted as page turns.
		if (!window.PalmSystem && (x < 20 || x > width - 20)) {
			return;
		}

		if (x < width * 0.30) {
			// Left 30% - previous page
			if (!this.overlaysShowing) {
				this.$.body.previousPage();
			} else {
				this.hideOverlays();
			}
		} else if (x > width * 0.70) {
			// Right 30% - next page
			if (!this.overlaysShowing) {
				this.$.body.nextPage();
			} else {
				this.hideOverlays();
			}
		} else {
			// Center 40% - toggle overlays
			this.showOverlays();
		}
	},

	handleNoteShowingChanged: function(inSender, showing) {
		// Notes visibility changed
	},

	handleEndOfBook: function(inSender, firstPage) {
		// Reached end or beginning of book
		this.log("End of book, firstPage: " + firstPage);
	},

	enableHistoryBack: function() {
		this.$.bottom_row.enableHistoryBack();
	},

	disableHistoryBack: function() {
		this.$.bottom_row.disableHistoryBack();
	},

	setAnimationConfig: function(val) {
		this.$.body.setAnimationConfig(val);
	},

	selectInitialFontType: function(fontType) {
		this.$.body.selectInitialFontType(fontType);
		this.$.top_row.setFontType(fontType);
	},

	selectInitialFontSize: function(fontSize) {
		this.$.body.selectInitialFontSize(fontSize);
		this.$.top_row.setFontSize(fontSize);
	},

	selectInitialTheme: function(theme) {
		this.$.body.selectInitialTheme(theme);
		this.$.top_row.setTheme(theme);
		this.updateThemeClass(theme);
	},

	handleWindowRotated: function() {
		if (this.pluginReady) {
			this.$.body.handleWindowRotated();
		}
	},

	handleLayoutSettingsChanged: function() {
		if (this.pluginReady) {
			this.$.body.relayoutIfNeeded();
		}
	},

	goToLocation: function(location) {
		this.$.body.goToLocation(location);
	},

	goToPosition: function(position) {
		this.$.body.goToPosition(position);
	},

	getCurrentPosition: function() {
		return this.currentLocStart;
	},

	// ========================================
	// DICTIONARY LOOK-UP (Define mode)
	// ========================================

	// Toggled from the book menu's "Define..." item.  The next page tap is
	// captured as a word.  We deliberately KEEP the toolbars visible: in Define
	// mode every page tap is a word look-up, so the book menu would otherwise be
	// unreachable — leaving no way to toggle the mode back off.
	handleDefineModeToggle: function() {
		this.setDefineMode(!this.defineMode);
		if (this.defineMode) {
			if (!this.overlaysShowing) this.showOverlays();
			enyo.windows.addBannerMessage($L("Tap a word to define"), "{}", "icon.png");
		}
	},

	setDefineMode: function(on) {
		this.defineMode = on;
		this.$.bottom_row.setDefineChecked(on);
	},

	// A page tap while in Define mode.  Always leaves Define mode (one lookup
	// per activation, even on failure), then resolves the tapped word.
	handleDefineTap: function(inEvent) {
		this.setDefineMode(false);
		var x = (inEvent.clientX !== undefined) ? inEvent.clientX : inEvent.pageX;
		var y = (inEvent.clientY !== undefined) ? inEvent.clientY : inEvent.pageY;
		var word = this.$.body.getWordAt(x, y);
		if (!word) {
			var reason = this.$.body.getLastWordFailReason();
			this.log("Define: no word at " + x + "," + y + " (" + reason + ")");
			enyo.windows.addBannerMessage($L("No word there") + (reason ? " (" + reason + ")" : ""), "{}", "icon.png");
			return;
		}
		this.lookupWord(word);
	},

	handleDefinitionClosed: function() {
		// Remove the tapped-word highlight when the definition card is dismissed.
		this.$.body.clearWordHighlight();
	},

	lookupWord: function(word) {
		var self = this;
		this.$.definitionPopup.showLoading(word);
		PapyrusDictionary.lookup(word, function(err, entry) {
			if (!err) {
				self.$.definitionPopup.showDefinition(word, entry);
			} else if (err === "notfound") {
				self.$.definitionPopup.showError(word, $L("No definition found."));
			} else {
				self.$.definitionPopup.showError(word, $L("Couldn't reach the dictionary. Check your connection."));
			}
		});
	},

	handleSharePage: function() {
		var text = this.$.body.getPageText();
		var title = (this.bookData && this.bookData.title) ? this.bookData.title : "Book";
		var subject = "From: " + title;

		if (window.PalmSystem && this.$.emailService) {
			try {
				this.$.emailService.call({
					id: "com.palm.app.email",
					params: {
						summary: subject,
						text: text
					}
				});
			} catch (e) {
				this.log("BookReader: email service error: " + e);
			}
		} else if (navigator.share) {
			navigator.share({ title: subject, text: text }).catch(function() {});
		} else {
			var body = text.length > 1800 ? text.slice(0, 1800) + "…" : text;
			window.location.href = "mailto:?subject=" + encodeURIComponent(subject) +
			                       "&body=" + encodeURIComponent(body);
		}
	},

	// ========================================
	// CLAUDE CHAT HAND-OFF (optional feature)
	// ========================================

	CLAUDE_APP_ID: "org.webosarchive.claudechat",
	// Cap the passage sent as launch params so we stay well under any webOS
	// launch-param size limit (three pages of text is normally a few KB).
	CLAUDE_CONTEXT_MAX: 7000,

	// True when the user's "Enable AI Features" preference is on. See
	// updateClaudeMenuAvailability() for the per-platform combination.
	isAIFeaturesEnabled: function() {
		try {
			return JSON.parse(localStorage.getItem("ereader_settings") || "{}").enableAIFeatures === true;
		} catch (e) {
			return false;
		}
	},

	detectClaudeApp: function() {
		if (window.PalmSystem && this.$.claudeListApps) {
			try { this.$.claudeListApps.call({}); } catch (e) { this.log("BookReader: claude listApps error: " + e); }
		}
	},

	handleClaudeListApps: function(inSender, inResponse) {
		var found = false;
		if (inResponse && inResponse.apps) {
			for (var i = 0; i < inResponse.apps.length; i++) {
				if (inResponse.apps[i].id === this.CLAUDE_APP_ID) { found = true; break; }
			}
		}
		this.claudeInstalled = found;
		this.log("BookReader: Claude Chat installed: " + found);
		this.updateClaudeMenuAvailability();
	},

	updateClaudeMenuAvailability: function() {
		var available;
		if (window.PalmSystem) {
			// webOS: hand off to the locally-installed Claude Chat app.
			available = !!(this.claudeInstalled && this.isAIFeaturesEnabled());
		} else {
			// PWA / browser: no local app to launch, but the open web is
			// available, so we open claude.ai instead. Setting-on is enough.
			available = this.isAIFeaturesEnabled();
		}
		if (this.$.bottom_row && this.$.bottom_row.setClaudeAvailability) {
			this.$.bottom_row.setClaudeAvailability(available);
		}
	},

	// Book-menu "Discuss in Claude..." — gather the previous/current/next page
	// text plus title/author and hand it to the Claude Chat app as context.
	handleDiscussInClaude: function() {
		var self = this;
		var title  = (this.bookData && this.bookData.title)  ? this.bookData.title  : "";
		var author = (this.bookData && this.bookData.author) ? this.bookData.author : "";

		this.$.body.getAdjacentPagesText(function(pages) {
			var context = "";
			if (pages.prev)    { context += "[Previous page]\n" + pages.prev + "\n\n"; }
			context += "[Current page]\n" + (pages.current || "") + "\n\n";
			if (pages.next)    { context += "[Next page]\n" + pages.next; }
			context = context.replace(/[ \t]+\n/g, "\n").trim();

			if (context.length > self.CLAUDE_CONTEXT_MAX) {
				context = context.slice(0, self.CLAUDE_CONTEXT_MAX) + "\n…";
			}
			self.launchClaudeChat(title, author, context);
		});
	},

	// Platform dispatch: webOS hands off to the local Claude Chat app; PWA /
	// browser opens the public claude.ai site with the passage prefilled.
	launchClaudeChat: function(title, author, context) {
		if (window.PalmSystem) {
			this.launchClaudeApp(title, author, context);
		} else {
			this.openClaudeWeb(title, author, context);
		}
	},

	launchClaudeApp: function(title, author, context) {
		if (!this.$.claudeService) { return; }
		try {
			// Values are URI-encoded so the receiver's decodeURIComponent round-
			// trips them (matches the JustType query convention in Claude Chat).
			this.$.claudeService.call({
				id: this.CLAUDE_APP_ID,
				params: {
					mode:    "bookchat",
					query:   "",
					title:   encodeURIComponent(title || ""),
					author:  encodeURIComponent(author || ""),
					context: encodeURIComponent(context || "")
				}
			});
		} catch (e) {
			this.log("BookReader: Claude launch error: " + e);
			enyo.windows.addBannerMessage($L("Couldn't open Claude Chat"), "{}", "icon.png");
		}
	},

	// claude.ai accepts a prefilled prompt via ?q=. There is no separate hidden-
	// context channel on the web, so we fold the framing + passage into one
	// prompt. The passage is trimmed so the FINAL encoded URL stays under a
	// conservative length — encodeURIComponent inflates text unpredictably
	// (spaces/newlines become %XX), so a raw-character cap wouldn't bound the URL
	// that the server actually sees. An over-long URL risks a 414.
	CLAUDE_WEB_URL_MAX: 2000,   // conservative; safe across virtually all servers/proxies

	openClaudeWeb: function(title, author, context) {
		var base = "https://claude.ai/new?q=";
		var book = title ? ('"' + title + '"' + (author ? " by " + author : "")) : "the book I'm reading";
		var prefix = "I'm reading " + book + ". Here's the passage I'm currently on:\n\n";
		var suffix = "\n\nI'd like to discuss it with you.";
		var self = this;

		var buildUrl = function(ctx, trimmed) {
			var prompt = prefix + ctx + (trimmed ? "\n…" : "") + suffix;
			return base + encodeURIComponent(prompt);
		};

		var ctx = context || "";
		var trimmed = false;
		var url = buildUrl(ctx, trimmed);
		// Shrink the passage (~12% per pass) until the whole encoded URL fits.
		while (url.length > this.CLAUDE_WEB_URL_MAX && ctx.length > 0) {
			ctx = ctx.slice(0, Math.floor(ctx.length * 0.88));
			trimmed = true;
			url = buildUrl(ctx, trimmed);
		}
		this.log("BookReader: Claude web URL length " + url.length + " (passage " + ctx.length + " chars)");

		try {
			window.open(url, "_blank");
		} catch (e) {
			this.log("BookReader: Claude web open error: " + e);
			window.location.href = url;
		}
	}
});
