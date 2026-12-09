/**
 * ereader.Main - Main application controller
 *
 * This is a simplified version of the Kindle app's Main.js that removes
 * all Amazon/KCF dependencies and focuses on local ePub file management.
 */
enyo.kind({
	name: "ereader.Main",
	kind: enyo.Control,
	className: "enyo-fit",
	published: {
		currentBook: null,
		storedSearchText: ""
	},
	components: [
		{kind: "ApplicationEvents", onWindowActivated: "windowActivatedHandler", onWindowDeactivated: "windowDeactivatedHandler", onWindowRotated: "handleWindowRotated"},
		{kind: "Helpers.Updater", name: "myUpdater"},

		// Toaster for slideout panels (TOC, search, markups)
		{kind: "Toaster", name: "toaster", scrim: true, flyInFrom: "right", style: "top:0px; bottom:0px; z-index:500;", lazy: false, onClose: "closeToaster", components: [
			{className: "enyo-sliding-view-shadow"},
			{kind: "VFlexBox", style: "width: 600px; max-width: 100vw;", flex: 1, height: "100%", components: [
				{kind: "ereader.panels.SlideoutPanel", flex: 1, name: "slideoutContents", onSlidingDragBtnClicked: "handleSlideoutDismissal", onSearchResultSelected: "handleSearchResultSelected", onSearchQueried: "handleSearchQueried", onMarkupsResultSelected: "handleMarkupsResultSelected", onResetFurthestPosition: "handleResetFurthestPosition"},
				{kind: "Toolbar", components: [
					{kind: "GrabButton", onclick: "closeToaster"},
					{kind: "Spacer"}
				]}
			]}
		]},

		// Main pane - switches between library and reader views
		{kind: "Pane", transitionKind: "enyo.transitions.Simple", name: "mainPane", className: "enyo-fit", components: [
			{kind: "ereader.panels.MainPanels", name: "navigator", flex: 1, onBookSelected: "handleBookSelection", onImportBook: "handleImportBook"},
			{kind: "ereader.BookReader", name: "reader", onLibrarySelected: "handleLibrarySelection", onSlideOutSelected: "handleSlideoutSelection", onSearchQueried: "handleSearchQueried", onReaderReady: "handleReaderReady", onLocalPositionUpdated: "handleLocalPositionUpdated"}
		]},

		// Application menu
		{kind: "AppMenu", name: "appMenu", lazy: false, components: [
			{caption: $L("Import ePub"), onclick: "showFilePicker"},
			{caption: $L("Add Sample Books"), onclick: "addSampleBooks"},
			{caption: $L("Sync Now"), onclick: "syncNow"},
			{caption: $L("Settings"), onclick: "showSettings"},
			{caption: $L("About"), onclick: "showAbout"}
		]},

		{name: "syncStatusPopup", kind: "Popup", scrim: true, lazy: false, style: "padding: 20px; text-align: center; width: 300px;", components: [
			{name: "syncStatusText", content: "", style: "margin-bottom: 15px; word-wrap: break-word;"},
			{kind: "Button", content: $L("OK"), className: "enyo-button-dark", onclick: "closeSyncStatus"}
		]},

		// Settings popup
		{kind: "ereader.userPreferences.Settings", name: "settingsPopup", onClose: "handleSettingsClosed"},

		// About popup
		{name: "aboutPopup", kind: "Popup", scrim: true, lazy: false, className: "aboutBox", style: "padding: 20px; text-align: center;", width: "300px", components: [
			{kind: "VFlexBox", align: "center", components: [
				{kind: "Image", src: "icon.png", style: "width: 64px; height: 64px; margin-bottom: 10px;"},
				{content: $L("Papyrus"), className: "aboutTitle"},
				{name: "versionText", content: "", className: "versText", style: "margin-bottom: 15px;"},
				{content: $L("Copyright 2026, codepoet"), style: "font-size: 14px; color: #666; margin-bottom: 15px;"},
				{kind: "Button", content: $L("OK"), className: "enyo-button-dark", onclick: "dismissAbout"}
			]},
		]},

		// Error popup
		{name: "errorPopup", kind: "Popup", style: "max-width:350px;", lazy: false, scrim: true, components: [
			{content: $L("An error has occurred."), className: "loginFormTitle", name: "errorTitle"},
			{content: $L("Please try again."), className: "loginFormDescription", name: "errorDescription"},
			{kind: "Button", content: $L("OK"), className: "enyo-button-dark", onclick: "dismissErr"}
		]},

		// Import/loading dialog.
		//   modal:true  - blocks taps on the library behind it, so the user cannot
		//                 start a competing action mid-import.
		//   scrim:false - deliberately NO dimming overlay. Commit 6841194 found
		//                 that a modal/scrim popup can delay WebSQL work on webOS 3
		//                 until it closes, which is the exact class of import
		//                 slowdown this rework exists to eliminate. Blocking input
		//                 does not require the scrim, so we take the safe half.
		// The fixed-width body keeps the dialog from resizing (and therefore
		// visually drifting off-center) as the progress text changes length.
		{name: "spinnerPopup", kind: "Popup", className: "spinner-popup", lazy: false, dismissWithClick: false, modal: true, scrim: false, components: [
			{kind: "VFlexBox", align: "center", style: "width: 320px;", components: [
				{kind: "Spinner", name: "importSpinner", showing: true},
				{name: "spinnerText", content: "Loading...", style: "color: white; margin-top: 10px; font-size: 16px; text-align: center;"},
				{kind: "Button", name: "spinnerCancelBtn", content: $L("Cancel"), showing: false, className: "enyo-button-negative", style: "margin-top: 14px; min-width: 160px;", onclick: "cancelActiveImport"}
			]}
		]},

		// File picker for importing ePubs (multi-select enabled)
		{kind: "FilePicker", name: "filePicker", fileType: ["document"], allowMultiSelect: true, onPickFile: "handleFilePicked"},

		// Custom file picker popup (for use with filemgr service)
		{name: "epubPickerPopup", kind: "Popup", scrim: true, lazy: false, className: "settingsBox", width: "500px", style: "padding: 20px; height: 500px;", components: [
			{kind: "VFlexBox", style: "height: 100%;", components: [
				{content: $L("Select ePub Files"), className: "loginFormTitle"},
				{content: $L("Tap files to select them for import"), className: "loginFormDescription"},
				{kind: "Scroller", name: "epubPickerScroller", flex: 1, style: "height: 340px;", components: [
					{kind: "VFlexBox", components: [
						{kind: "RowGroup", name: "epubFileGroup", components: [
							{kind: "VirtualRepeater", name: "epubFileRepeater", onSetupRow: "setupEpubFileRow", components: [
								{kind: "Item", name: "epubFileItem", layoutKind: "HFlexLayout", align: "center", tapHighlight: true, onclick: "toggleEpubFileSelection", components: [
									{kind: "CheckBox", name: "epubFileCheckbox", onclick: "epubCheckboxClicked"},
									{kind: "VFlexBox", flex: 1, style: "margin-left: 10px; overflow: hidden;", components: [
										{name: "epubFileName", style: "font-size: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"},
										{name: "epubFilePath", style: "font-size: 12px; color: #888; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"}
									]},
									{name: "epubFileSize", style: "color: #666; font-size: 14px; margin-left: 10px;"}
								]}
							]}
						]}
					]}
				]},
				{name: "epubPickerEmpty", content: $L("No ePub files found. Try placing .epub files in /media/internal/ebooks/"), className: "loginFormDescription", style: "text-align: center; padding: 40px 0;", showing: false},
				{kind: "HFlexBox", style: "margin-top: 10px;", components: [
					{kind: "Button", content: $L("Cancel"), flex: 1, className: "enyo-button-light", onclick: "cancelEpubPicker"},
					{kind: "Button", name: "importSelectedBtn", content: $L("Import Selected"), flex: 1, className: "enyo-button-dark", onclick: "importSelectedEpubs", disabled: true}
				]}
			]}
		]},

		// Palm services
		{name: "openBrowser", kind: enyo.PalmService, service: "palm://com.palm.applicationManager/", method: "launch"},
		{name: "DimService", kind: "PalmService", service: "palm://com.palm.display/control/"},
		{name: "listAppsService", kind: "PalmService", service: "palm://com.palm.applicationManager/", method: "listApps", onResponse: "handleListAppsResponse"},
		{name: "fileMgrService", kind: "PalmService", service: "palm://ca.canucksoftware.filemgr/", method: "listFiles", onResponse: "handleFileMgrResponse"},
		{name: "mediaRescanService", kind: "PalmService", service: "palm://com.palm.db/", method: "find"}
	],

	// Internal state
	library: null,
	configData: {},
	fileMgrAvailable: null,  // null = not checked, true/false = checked
	epubFilesFound: [],      // Files found by filemgr for custom picker
	epubFilesSelected: {},   // Map of selected file paths

	create: function() {
		this.inherited(arguments);

		this.currentBook = null;
		this.currentBookChanged();
		this.storedSearchText = "";
		this.storedSearchTextChanged();

		enyo.keyboard.setResizesWindow(false);

		// Migrate old library data (fix locationsTotal scale)
		this.migrateLibraryData();

		// Initialize the library
		this.library = new Library("ereader_lib", enyo.bind(this, "libraryLoaded"));

		// Set up global reference
		window.EReaderApp = this;

		// Android (Cordova) hardware back button. Listening for "backbutton"
		// replaces Android's default (exit), so the library case exits explicitly.
		if (window.cordova) {
			document.addEventListener("deviceready", enyo.bind(this, function() {
				document.addEventListener("backbutton", enyo.bind(this, "handleAndroidBack"), false);
			}), false);
		}

		// Load saved settings
		this.loadSettings();

		// Account sync: fetch reader prefs saved from other devices and
		// re-apply if anything changed (no-op in WebDAV mode or when
		// sync is off; loadSettings reads localStorage fresh each call).
		var self = this;
		PapyrusSyncManager.pullSettings(function(changed) {
			if (changed) { self.loadSettings(); }
		});

		// Reclaim book databases nothing points at any more - e.g. from an
		// import that was killed midway by a swipe-away or a reboot. Delayed so
		// it never competes with launch, and it only touches registry entries
		// older than a day so it can never race a running import. See audit F6.
		setTimeout(function() {
			try {
				new FileImporter().sweepOrphanDbs(86400000);
			} catch (e) {
				enyo.warn("DB sweep failed: " + e);
			}
		}, 15000);
	},

	/**
	 * Migrate old library data to fix locationsTotal scale issue.
	 * Old imports stored byte length instead of normalized 0-10000 scale.
	 */
	migrateLibraryData: function() {
		try {
			var libraryJson = localStorage.getItem("ereader_library");
			if (!libraryJson) return;

			var library = JSON.parse(libraryJson);
			var migrated = false;

			for (var i = 0; i < library.length; i++) {
				var book = library[i];
				// If locationsTotal > 10000, it's using the old byte-length scale
				if (book.locationsTotal && book.locationsTotal > 10000) {
					enyo.log("Migrating book '" + book.title + "': locationsTotal " + book.locationsTotal + " -> 10000");
					// Convert locationsCompleted from byte position to 0-10000 scale
					if (book.locationsCompleted && book.locationsCompleted > 0) {
						var oldPercent = book.locationsCompleted / book.locationsTotal;
						book.locationsCompleted = Math.floor(oldPercent * 10000);
					}
					book.locationsTotal = 10000;
					migrated = true;
				}
			}

			if (migrated) {
				localStorage.setItem("ereader_library", JSON.stringify(library));
				enyo.log("Library migration complete");
			}
		} catch (e) {
			enyo.log("Library migration error: " + e);
		}
	},

	rendered: function() {
		this.inherited(arguments);
		// Start on the library view
		this.$.mainPane.selectViewByName("navigator", true);
	},

	// ========================================
	// LIBRARY INITIALIZATION
	// ========================================

	libraryLoaded: function(library) {
		this.log("Library loaded with " + library.entries.length + " books");

		if (this.$.navigator) {
			this.$.navigator.rebuildView();
		}
		if (window.PalmSystem) {
			this.$.myUpdater.CheckForUpdate("Papyrus eReader");
		}
	},

	importMultipleBooks: function(filePaths) {
		var self = this;
		var index = 0;
		var total = filePaths.length;
		var importer = new FileImporter();

		// Show progress spinner immediately
		self.showImportProgress(1, total);

		var importNext = function() {
			if (index >= total) {
				// All done, hide spinner and refresh view
				self.hideImportProgress();
				if (self.$.navigator) {
					self.$.navigator.rebuildView();
				}
				return;
			}

			// Update progress text
			self.showImportProgress(index + 1, total);

			// Import directly using FileImporter (bypass importEpubFile to avoid spinner conflict)
			importer.importEpub(filePaths[index], function(book, error) {
				if (error) {
					self.log("Import error for " + filePaths[index] + ": " + error);
				} else if (book) {
					self.log("Successfully imported: " + book.title);
				}
				index++;
				// Small delay between imports to let UI update
				setTimeout(importNext, 100);
			});
		};

		importNext();
	},

	showImportProgress: function(current, total) {
		var text = "Importing books...";
		if (total > 0) {
			text = "Importing book " + current + " of " + total + "...";
		}
		this.log("showImportProgress: " + text);
		this.showSpinnerPopup(text);
	},

	hideImportProgress: function() {
		this.log("hideImportProgress");
		this.hideSpinnerPopup();
	},

	/**
	 * Show spinner popup with message
	 */
	showSpinnerPopup: function(message, showCancel) {
		if (this.$.spinnerText) {
			this.$.spinnerText.setContent(message || "Loading...");
		}
		if (this.$.importSpinner) {
			this.$.importSpinner.show();
		}
		// Cancel is only meaningful for imports, which are the only cancellable
		// long operation; other spinner users (scanning, sample books) pass nothing.
		if (this.$.spinnerCancelBtn) {
			this.$.spinnerCancelBtn.setShowing(showCancel === true);
		}
		// Only call openAtCenter() once; subsequent calls just update the text.
		// Calling openAtCenter() every time re-triggers the open animation,
		// which resets the visible text instead of updating it.
		if (this.$.spinnerPopup && !this.spinnerPopupOpen) {
			this.spinnerPopupOpen = true;
			this.$.spinnerPopup.openAtCenter();
		}
	},

	/**
	 * Hide spinner popup
	 */
	hideSpinnerPopup: function() {
		this.spinnerPopupOpen = false;
		if (this.$.spinnerPopup) {
			this.$.spinnerPopup.close();
		}
		if (this.$.importSpinner) {
			this.$.importSpinner.hide();
		}
	},

	/**
	 * Cancel the running import (Cancel button on the import dialog).
	 *
	 * This genuinely stops the engine: ImportSession.cancel() makes every
	 * deferred step in EpubReader/HTMLBook/Inflate return immediately, so the
	 * chain dies instead of continuing to parse and write in the background
	 * (audit F1).  The per-book callback never fires for a silent cancel, so
	 * the queue is advanced by the watchdog, which we shorten here to make the
	 * handoff prompt.
	 */
	cancelActiveImport: function() {
		if (ImportSession.current) {
			ImportSession.current.cancel("user cancelled");
		}
		if (this.$.spinnerText) {
			this.$.spinnerText.setContent("Cancelling...");
		}
		if (this.$.spinnerCancelBtn) {
			this.$.spinnerCancelBtn.setShowing(false);
		}
		// Re-arm the watchdog on its short cancelled-import path so importNext()
		// picks up the next book (or closes out) within a second.
		if (this._importKeepAlive) {
			this._importKeepAlive("Cancelling...");
		}
	},

	// ========================================
	// SETTINGS MANAGEMENT
	// ========================================

	loadSettings: function() {
		// Load settings from localStorage
		try {
			var savedSettings = localStorage.getItem("ereader_settings");
			if (savedSettings) {
				this.configData = JSON.parse(savedSettings);
			} else {
				this.configData = this.getDefaultSettings();
				this.saveSettings();
			}
		} catch (e) {
			this.configData = this.getDefaultSettings();
		}

		// Apply settings
		this.applySettings();
	},

	saveSettings: function() {
		try {
			localStorage.setItem("ereader_settings", JSON.stringify(this.configData));
		} catch (e) {
			this.log("Failed to save settings: " + e);
		}
	},

	getDefaultSettings: function() {
		return {
			settingAnimation: false,
			currentAppView: "library",
			currentBook: null,
			currentContentView: "ereader.contentContainer.GridViewItem",
			currentContentSort: "lastAccessed",
			currentFontType: 0,
			currentFontSize: 20,
			currentTheme: 0
		};
	},

	applySettings: function() {
		// Apply content view type
		if (this.$.navigator && this.configData.currentContentView) {
			this.$.navigator.selectContentViewType(this.configData.currentContentView);
		}

		// Apply animation setting
		if (this.$.reader && this.configData.settingAnimation !== undefined) {
			this.$.reader.setAnimationConfig(this.configData.settingAnimation);
		}

		// Apply content sort
		if (this.$.navigator && this.configData.currentContentSort) {
			this.$.navigator.selectContentSort(this.configData.currentContentSort);
		}

		// Apply font settings to reader
		if (this.$.reader) {
			this.$.reader.selectInitialFontType(this.configData.currentFontType || 0);
			this.$.reader.selectInitialFontSize(this.configData.currentFontSize || 20);
			this.$.reader.selectInitialTheme(this.configData.currentTheme || 0);
		}
	},

	updateSetting: function(key, value) {
		// Read fresh settings from localStorage to avoid overwriting changes
		// made by Settings popup while this.configData was cached
		try {
			var freshSettings = JSON.parse(localStorage.getItem("ereader_settings") || "{}");
			freshSettings[key] = value;
			this.configData = freshSettings;
			localStorage.setItem("ereader_settings", JSON.stringify(freshSettings));
		} catch (e) {
			this.configData[key] = value;
			this.saveSettings();
		}
	},

	// ========================================
	// BOOK SELECTION AND NAVIGATION
	// ========================================

	handleBookSelection: function(inSender, book) {
		this.log("Book selected: " + book.title);
		this.selectBook(book);
	},

	selectBook: function(book) {
		if (!book || !book.bookFilePath) {
			this.showError("Invalid book", "The selected book cannot be opened.");
			return;
		}

		this.currentBook = book;
		this.currentBookChanged();

		// Update last accessed time
		book.lastAccessed = Date.now();

		// Save current book to settings
		this.updateSetting("currentBook", {
			asin: book.asin,
			title: book.title
		});
		this.updateSetting("currentAppView", "reader");

		// Switch to reader view
		this.$.mainPane.selectViewByName("reader", true);

		// Open the book in the reader
		this.$.reader.openBook(book);

		// Apply the user's screen timeout preference while reading
		this.disableDim();
	},

	// Back while reading closes the book, exactly like the toolbar's library
	// button (BookReader.handleLibrarySelected saves position, stops volume
	// keys, closes popups, then fires onLibrarySelected -> handleLibrarySelection).
	// Back from the library leaves the app, as Android users expect.
	handleAndroidBack: function() {
		if (this.$.mainPane.getViewName() === "reader") {
			this.$.reader.handleLibrarySelected();
		} else if (navigator.app && navigator.app.exitApp) {
			navigator.app.exitApp();
		}
	},

	handleLibrarySelection: function() {
		this.log("Returning to library");

		// Save reading position if we have a current book
		if (this.currentBook) {
			this.saveReadingPosition();
		}

		this.currentBook = null;
		this.currentBookChanged();

		this.updateSetting("currentAppView", "library");

		// Switch to library view
		this.$.mainPane.selectViewByName("navigator", true);

		// Re-enable screen dimming
		this.enableDim();

		// Refresh library view
		if (this.$.navigator) {
			this.$.navigator.rebuildView();
		}
	},

	saveReadingPosition: function() {
		if (!this.currentBook || !this.$.reader) return;

		// Fold in the current page in case it is somehow ahead of the in-memory
		// high-water mark (handleLocalPositionUpdated normally keeps them in sync).
		var position = this.$.reader.getCurrentPosition();
		if (position !== undefined && position > (this.currentBook.locationsCompleted || 0)) {
			this.currentBook.locationsCompleted = position;
		}
		this.currentBook.lastAccessed = Date.now();
		this.updateBookInLibrary(this.currentBook);

		// Always push the durable high-water mark on exit / deactivate, even when
		// locationsCompleted was already advanced (and persisted) per page turn by
		// handleLocalPositionUpdated.  The old code gated the push behind the same
		// guard as the local write, so once the in-memory value advanced the server
		// was never updated and other devices fell behind.
		var book = this.currentBook;
		var highWater = book.locationsCompleted || 0;
		if (highWater > 0) {
			PapyrusSyncManager.pushPosition(book.title, book.author, book.epubIdentifier || null, highWater, []);
		}
	},

	updateBookInLibrary: function(book) {
		try {
			var libraryJson = localStorage.getItem("ereader_library");
			var library = libraryJson ? JSON.parse(libraryJson) : [];

			// Find and update the book
			for (var i = 0; i < library.length; i++) {
				if (library[i].asin === book.asin) {
					library[i].locationsCompleted = book.locationsCompleted;
					library[i].lastAccessed = book.lastAccessed;
					break;
				}
			}

			localStorage.setItem("ereader_library", JSON.stringify(library));
		} catch (e) {
			this.log("Failed to save reading position: " + e);
		}
	},

	/**
	 * Refresh library view (after clearing or changes)
	 */
	refreshLibrary: function() {
		this.log("Refreshing library...");
		// Rebuild the view
		if (this.$.navigator) {
			this.$.navigator.rebuildView();
		}
		// No auto-import - user must use "Import ePub" button
	},

	// ========================================
	// FILE IMPORT
	// ========================================

	addSampleBooks: function() {
		var self = this;
		var importer = new FileImporter();
		self.showSpinnerPopup("Adding sample books...");
		importer.installSampleBooks(
			function(current, total) {
				self.showSpinnerPopup("Adding sample " + current + " of " + total + "...");
			},
			function() {
				self.hideSpinnerPopup();
				if (self.$.navigator) {
					self.$.navigator.rebuildView();
				}
			}
		);
	},

	showFilePicker: function() {
		// Check if filemgr is available (first time only)
		if (this.fileMgrAvailable === null) {
			this.checkForFileMgr();
		} else if (this.fileMgrAvailable) {
			this.showFileMgrPicker();
		} else {
			this.showFilePickerWithRescan();
		}
	},

	/**
	 * Check if ca.canucksoftware.filemgr is installed
	 */
	checkForFileMgr: function() {
		this.log("Checking for filemgr service...");
		if (window.PalmSystem && this.$.listAppsService) {
			this.$.listAppsService.call({});
		} else {
			// Not on device, use built-in picker
			this.fileMgrAvailable = false;
			this.$.filePicker.pickFile();
		}
	},

	/**
	 * Handle response from listApps service
	 */
	handleListAppsResponse: function(inSender, inResponse) {
		this.log("listApps response received");
		var found = false;

		if (inResponse && inResponse.apps) {
			for (var i = 0; i < inResponse.apps.length; i++) {
				if (inResponse.apps[i].id === "ca.canucksoftware.filemgr") {
					found = true;
					break;
				}
			}
		}

		this.fileMgrAvailable = found;
		this.log("filemgr available: " + found);

		if (found) {
			this.showFileMgrPicker();
		} else {
			this.showFilePickerWithRescan();
		}
	},

	/**
	 * Trigger media rescan and show built-in FilePicker
	 */
	showFilePickerWithRescan: function() {
		var self = this;
		this.log("Triggering media rescan before showing FilePicker...");

		// Trigger rescan of media database to pick up new files
		if (this.$.mediaRescanService) {
			try {
				this.$.mediaRescanService.call({
					query: {from: "com.palm.media.types:1"}
				});
			} catch (e) {
				this.log("Media rescan error: " + e);
			}
		}

		// Give the indexer a moment to process, then show picker
		setTimeout(function() {
			self.$.filePicker.pickFile();
		}, 500);
	},

	/**
	 * Use filemgr service to scan for ePub files
	 */
	showFileMgrPicker: function() {
		this.log("Using filemgr to scan for ePubs...");
		this.epubFilesFound = [];
		this.epubFilesSelected = {};
		this.directoriesScanned = 0;
		this.directoriesToScan = [
			"/media/internal",
			"/media/internal/ebooks",
			"/media/internal/books",
			"/media/internal/Documents",
			"/media/internal/downloads"
		];

		// Show spinner while scanning
		this.showSpinnerPopup("Scanning for ePub files...");

		// Start scanning directories
		this.scanNextDirectory();
	},

	/**
	 * Scan the next directory in the queue
	 */
	scanNextDirectory: function() {
		if (this.directoriesScanned >= this.directoriesToScan.length) {
			// Done scanning, show picker
			this.hideSpinnerPopup();
			this.showEpubPickerPopup();
			return;
		}

		var path = this.directoriesToScan[this.directoriesScanned];
		this.log("Scanning directory: " + path);

		if (this.$.fileMgrService) {
			this.$.fileMgrService.call({
				path: path,
				sort: "name",
				ascending: true
			});
		} else {
			// Service not available, skip to next
			this.directoriesScanned++;
			this.scanNextDirectory();
		}
	},

	/**
	 * Handle response from filemgr listFiles service
	 */
	handleFileMgrResponse: function(inSender, inResponse) {
		// Check for successful response with items
		if (inResponse && inResponse.returnValue !== false && inResponse.items) {
			for (var i = 0; i < inResponse.items.length; i++) {
				var item = inResponse.items[i];
				// Skip hidden files (starting with ".")
				if (item.name && item.name.charAt(0) === ".") {
					continue;
				}
				// Check if it's an epub file (by type or name)
				if (item.type === "epub" || (item.name && item.name.toLowerCase().indexOf(".epub") !== -1)) {
					// Check for duplicates (by path)
					var isDuplicate = false;
					for (var j = 0; j < this.epubFilesFound.length; j++) {
						if (this.epubFilesFound[j].path === item.path) {
							isDuplicate = true;
							break;
						}
					}
					if (!isDuplicate) {
						this.epubFilesFound.push({
							name: item.name,
							path: item.path,
							size: item.size || this.formatFileSize(item.bytes)
						});
					}
				}
			}
		} else if (inResponse && inResponse.returnValue === false) {
			// Directory doesn't exist or error - just log and continue
			this.log("Directory scan failed: " + (inResponse.errorText || "directory not found"));
		}

		// Continue to next directory
		this.directoriesScanned++;
		this.scanNextDirectory();
	},

	/**
	 * Format file size in human readable form
	 */
	formatFileSize: function(bytes) {
		if (!bytes) return "";
		if (bytes < 1024) return bytes + " B";
		if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
		return (bytes / (1024 * 1024)).toFixed(1) + " MB";
	},

	/**
	 * Show the custom epub picker popup
	 */
	showEpubPickerPopup: function() {
		this.log("Found " + this.epubFilesFound.length + " ePub files");

		if (this.epubFilesFound.length === 0) {
			this.$.epubPickerEmpty.setShowing(true);
			this.$.epubPickerScroller.setShowing(false);
			this.$.importSelectedBtn.setShowing(false);
		} else {
			this.$.epubPickerEmpty.setShowing(false);
			this.$.epubPickerScroller.setShowing(true);
			this.$.importSelectedBtn.setShowing(true);
			this.$.epubFileRepeater.render();
		}

		this.updateImportButtonState();
		this.$.epubPickerPopup.openAtCenter();
	},

	/**
	 * Setup row for epub file repeater
	 */
	setupEpubFileRow: function(inSender, inIndex) {
		if (inIndex < this.epubFilesFound.length) {
			var file = this.epubFilesFound[inIndex];
			this.$.epubFileName.setContent(file.name);
			// Show directory path (remove filename and /media/internal prefix for brevity)
			var dirPath = file.path.replace(/\/[^\/]+$/, "").replace("/media/internal", "");
			this.$.epubFilePath.setContent(dirPath || "/");
			this.$.epubFileSize.setContent(file.size);
			this.$.epubFileCheckbox.setChecked(!!this.epubFilesSelected[file.path]);
			return true;
		}
		return false;
	},

	/**
	 * Toggle selection when row is tapped
	 */
	toggleEpubFileSelection: function(inSender, inEvent) {
		var index = inEvent.rowIndex;
		if (index !== undefined && index < this.epubFilesFound.length) {
			var file = this.epubFilesFound[index];
			if (this.epubFilesSelected[file.path]) {
				delete this.epubFilesSelected[file.path];
			} else {
				this.epubFilesSelected[file.path] = true;
			}
			this.$.epubFileRepeater.renderRow(index);
			this.updateImportButtonState();
		}
	},

	/**
	 * Handle checkbox click (prevent double-toggle)
	 */
	epubCheckboxClicked: function(inSender, inEvent) {
		// Stop propagation to prevent toggleEpubFileSelection from also firing
		inEvent.stopPropagation();
		this.toggleEpubFileSelection(inSender, inEvent);
	},

	/**
	 * Update the import button enabled state
	 */
	updateImportButtonState: function() {
		var count = Object.keys(this.epubFilesSelected).length;
		this.$.importSelectedBtn.setDisabled(count === 0);
		if (count > 0) {
			this.$.importSelectedBtn.setContent("Import " + count + " Selected");
		} else {
			this.$.importSelectedBtn.setContent("Import Selected");
		}
	},

	/**
	 * Cancel the epub picker
	 */
	cancelEpubPicker: function() {
		this.$.epubPickerPopup.close();
	},

	/**
	 * Import selected epub files
	 */
	importSelectedEpubs: function() {
		var filePaths = Object.keys(this.epubFilesSelected);
		this.$.epubPickerPopup.close();

		if (filePaths.length > 0) {
			this.importMultipleEpubs(filePaths);
		}
	},

	handleFilePicked: function(inSender, inResponse) {
		this.log("FilePicker response received");
		if (window.__papyrusCloseIOSPickerOverlay) {
			window.__papyrusCloseIOSPickerOverlay();
		}

		// Browser environment: webos-compat.js FilePicker stub passes File objects directly.
		// Use duck-typing (.name is a string) instead of instanceof Blob — on some iOS
		// versions File objects from the native picker fail the Blob realm check, causing
		// the code to fall through silently to the webOS string-path handler below.
		if (Array.isArray(inResponse) && inResponse.length > 0 &&
				inResponse[0] !== null && typeof inResponse[0] === 'object' &&
				typeof inResponse[0].name === 'string') {
			var epubFiles = inResponse.filter(function(f) {
				return f.name && f.name.toLowerCase().indexOf('.epub') !== -1;
			});
			var skipped = inResponse.length - epubFiles.length;
			if (epubFiles.length > 0) {
				if (skipped > 0) this.log("Skipped " + skipped + " non-ePub file(s)");
				this.importMultipleEpubs(epubFiles);
			} else {
				this.showError("Import Error", "Please select ePub files only (.epub)");
			}
			return;
		}

		// webOS path: extract file paths from response objects
		var allPaths = [];
		if (inResponse) {
			// FilePicker returns an array of selected files
			if (Array.isArray(inResponse) && inResponse.length > 0) {
				for (var i = 0; i < inResponse.length; i++) {
					var path = inResponse[i].fullPath || inResponse[i].path;
					if (path) {
						allPaths.push(path);
					}
				}
			} else if (inResponse.fullPath) {
				allPaths.push(inResponse.fullPath);
			} else if (inResponse.path) {
				allPaths.push(inResponse.path);
			} else if (typeof inResponse === "string") {
				allPaths.push(inResponse);
			} else if (inResponse.result && inResponse.result.fullPath) {
				allPaths.push(inResponse.result.fullPath);
			}
		}

		// Filter to only .epub files
		var filePaths = [];
		var skippedCount = 0;
		for (var i = 0; i < allPaths.length; i++) {
			if (allPaths[i].toLowerCase().indexOf(".epub") !== -1) {
				filePaths.push(allPaths[i]);
			} else {
				skippedCount++;
			}
		}

		if (filePaths.length > 0) {
			this.log("Importing " + filePaths.length + " ePub file(s)");
			if (skippedCount > 0) {
				this.log("Skipped " + skippedCount + " non-ePub file(s)");
			}
			this.importMultipleEpubs(filePaths);
		} else if (skippedCount > 0) {
			// User selected files but none were epubs
			this.showError("Import Error", "Please select ePub files only (.epub)");
		} else {
			this.log("No file paths in response");
		}
	},

	handleImportBook: function(inSender, filePath) {
		// If no file path provided, open the file picker
		if (!filePath) {
			this.showFilePicker();
		} else {
			this.importMultipleEpubs([filePath]);
		}
	},

	importMultipleEpubs: function(filePaths) {
		if (!filePaths || filePaths.length === 0) {
			return;
		}
		// Single-flight: a second concurrent import competes for the JS thread
		// and the WebSQL queue and makes both crawl (audit F3).
		if (ImportSession.current) {
			this.showError("Import", "An import is already running. Please wait for it to finish, or cancel it.");
			return;
		}

		this.dismissIOSPickerOverlay();

		// Keep the screen on for the duration of the import.
		enyo.windows.setWindowProperties(window, {blockScreenTimeout: true});

		var self = this;
		var total = filePaths.length;
		var current = 0;
		var successCount = 0;
		var errors = [];

		function importNext() {
			if (current >= total) {
				// All done - restore normal screen timeout behavior.
				enyo.windows.setWindowProperties(window, {blockScreenTimeout: false});

				self.hideSpinnerPopup();

				// Refresh library view
				if (self.$.navigator) {
					self.$.navigator.rebuildView();
				}

				// Show summary if there were errors
				if (errors.length > 0) {
					self.showError("Import Complete",
						successCount + " book(s) imported successfully.\n" +
						errors.length + " failed.");
				} else {
					self.log("Successfully imported " + successCount + " book(s)");
				}
				return;
			}

			var filePath = filePaths[current];
			var displayName = typeof filePath === 'string' ? filePath : (filePath.name || 'unknown');
			self.log("Importing: " + displayName);

			var importer = new FileImporter();
			var importCallbackFired = false;
			var importWatchdog = null;
			var lastSpinnerUpdate = 0;
			var lastImportPhase = "";
			var contentProcessingStarted = false;

			// Progress-aware watchdog: resets every time keepAlive(phase) is called.
			// DOM updates are throttled to once per second so the browser actually
			// gets a chance to repaint. Chunks fire faster than frames render on
			// the TouchPad, so without throttling the user never sees the updates.
			var keepAlive = function(phase) {
				if (importCallbackFired) return;
				lastImportPhase = phase || lastImportPhase;
				if (lastImportPhase.indexOf("Processing") >= 0 || lastImportPhase.indexOf("Encoding image") >= 0 || lastImportPhase.indexOf("Writing image") >= 0) {
					contentProcessingStarted = true;
				}
				var forceSpinnerUpdate = lastImportPhase.indexOf("Encoding image") >= 0 || lastImportPhase.indexOf("Writing image") >= 0;

				// Throttle DOM updates to once per second regardless of how fast
				// chunks fire, so each update is visible before the next one.
				var now = Date.now();
				var elapsed = now - lastSpinnerUpdate;
				if (forceSpinnerUpdate || elapsed >= 2000) {
					lastSpinnerUpdate = now;
					var msg = "Importing " + (current + 1) + " of " + total;
					var phaseStr = phase || "";
					msg += phaseStr ? (": " + phaseStr) : "...";
					self.showSpinnerPopup(msg, true);
				}

				clearTimeout(importWatchdog);
				// A cancelled import stops silently - its per-book callback never
				// fires - so watch for that on a short timer and hand the queue along.
				var cancelled = !!(importer.session && importer.session.cancelled);
				var timeoutMs = cancelled ? 500 : (contentProcessingStarted ? 300000 : 180000);
				importWatchdog = setTimeout(function() {
					if (!importCallbackFired) {
						if (importer.session && importer.session.cancelled) {
							importCallbackFired = true;
							self.log("Import cancelled: " + displayName);
							errors.push(displayName + ": " + importer.session.failReason);
							current++;
							setTimeout(importNext, 100);
							return;
						}
						if (contentProcessingStarted) {
							self.log("Import watchdog: still processing " + displayName + " (phase: " + (lastImportPhase || "content") + ")");
							lastSpinnerUpdate = 0;
							keepAlive(lastImportPhase || "Processing content...");
							return;
						}
						importCallbackFired = true;
						self.log("Import watchdog: no activity for " + Math.round(timeoutMs / 1000) + "s on " + displayName);
						// Actually stop the engine. Before this, an abandoned import kept
						// parsing and writing for minutes, competing with whatever the user
						// did next - the main source of nondeterministic timings (audit F1).
						if (importer.session) { importer.session.cancel("watchdog timeout"); }
						errors.push(displayName + ": timed out");
						current++;
						self.hideSpinnerPopup();
						setTimeout(function() {
							self.showError("Import Error", "Import timed out. The file may be corrupt or too large.");
						}, 250);
						// Keep the multi-book queue moving; it used to stall here (audit F4).
						setTimeout(importNext, 400);
					}
				}, timeoutMs);
			};
			self._importKeepAlive = keepAlive;
			keepAlive(); // arm the watchdog

			importer.importEpub(filePath, function(book, error) {
				if (importCallbackFired) return;
				importCallbackFired = true;
				clearTimeout(importWatchdog);

				if (error) {
					self.log("Import error for " + displayName + ": " + error);
					errors.push(displayName + ": " + error);
					enyo.windows.addBannerMessage("Import failed: " + displayName.split("/").pop(), "{}", "icon.png");
				} else if (book) {
					successCount++;
					self.log("Imported: " + book.title);
					enyo.windows.addBannerMessage("Imported: " + book.title, "{}", "icon.png");
				}

				current++;
				// Small delay between imports to let UI update
				setTimeout(importNext, 100);
			}, keepAlive);
		}

		importNext();
	},

	dismissIOSPickerOverlay: function() {
		if (window.__papyrusCloseIOSPickerOverlay) {
			window.__papyrusCloseIOSPickerOverlay();
		}
		var overlay = document.getElementById("papyrus-ios-picker-overlay");
		if (overlay) {
			overlay.style.display = "none";
			overlay.style.visibility = "hidden";
			overlay.style.opacity = "0";
			overlay.style.pointerEvents = "none";
			if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
			if (overlay.remove) overlay.remove();
		}
	},

	// Single file import (convenience wrapper)
	importEpubFile: function(filePath) {
		this.importMultipleEpubs([filePath]);
	},

	// ========================================
	// SLIDEOUT PANEL (TOC, SEARCH, MARKUPS)
	// ========================================

	handleSlideoutSelection: function(inSender, view) {
		this.showToaster(view);
	},

	showToaster: function(view) {
		if (this.$.slideoutContents) {
			this.$.slideoutContents.selectView(view);

			if (this.currentBook) {
				this.$.slideoutContents.setCurrentBook(this.currentBook);
			}
		}
		this.$.toaster.open();
	},

	closeToaster: function() {
		this.$.toaster.close();
	},

	handleSlideoutDismissal: function() {
		this.closeToaster();
	},

	handleSearchResultSelected: function(inSender, result) {
		this.closeToaster();
		if (this.$.reader && result && result.location) {
			this.$.reader.goToLocation(result.location);
		}
	},

	handleSearchQueried: function(inSender, searchText) {
		// Guard: SearchView.doSearch() fires onSearchQueried back up through
		// SlideoutPanel, which would re-enter here and cause infinite recursion.
		if (this._searchInProgress) return;

		var text = searchText && searchText.trim();
		this.storedSearchText = text || "";
		if (!text || text.length < 2) return;

		this.log("Main: handleSearchQueried '" + text + "'");

		this._searchInProgress = true;
		try {
			this.showToaster("search");
			var sv = this.$.slideoutContents && this.$.slideoutContents.$.searchView;
			if (sv) {
				sv.$.searchInput.setValue(text);
				sv.doSearch();
			}
		} finally {
			this._searchInProgress = false;
		}
	},

	handleMarkupsResultSelected: function(inSender, result) {
		this.closeToaster();
		if (this.$.reader && result && result.location) {
			this.$.reader.goToLocation(result.location);
		}
	},

	// User accidentally scanned/searched ahead and wants the "furthest read
	// position" high-water mark pulled back to wherever they're actually
	// reading right now. Deliberately bypasses the usual "only moves forward"
	// guards (handleLocalPositionUpdated / saveReadingPosition) since this is
	// an explicit correction, not an in-session advance.
	handleResetFurthestPosition: function() {
		if (!this.currentBook || !this.$.reader) return;
		var position = this.$.reader.getCurrentPosition();
		if (position === undefined || position === null) return;

		this.currentBook.locationsCompleted = position;
		this.currentBook.lastAccessed = Date.now();
		this.updateBookInLibrary(this.currentBook);

		// Refresh the panel so the row shows the corrected percentage immediately.
		if (this.$.slideoutContents && this.$.slideoutContents.$.markupsView) {
			this.$.slideoutContents.$.markupsView.rebuildList();
		}

		var book = this.currentBook;
		PapyrusSyncManager.pushPosition(book.title, book.author, book.epubIdentifier || null, position, []);
	},

	// ========================================
	// READER EVENTS
	// ========================================

	handleReaderReady: function() {
		this.log("Reader is ready");
	},

	syncNow: function() {
		// Guard against duplicate invocations from the same tap (iOS/Chrome fire both
		// a synthetic Enyo event and a native isTrusted click, which would start two
		// independent pull→push cycles and show the success popup twice).
		if (this._syncInProgress) return;

		var settings = PapyrusSyncManager.getSettings();
		if (!settings.syncEnabled) {
			this.showSyncStatus("Sync is not enabled.\nEnable it in Settings.");
			return;
		}
		if (!this.currentBook) {
			this.showSyncStatus("Open a book to sync your position.");
			return;
		}

		this._syncInProgress = true;
		var self = this;
		var book = this.currentBook;
		var localPos = book.locationsCompleted || 0;
		this.log("Sync: manual sync started, local position=" + localPos);

		// Step 1: pull first so we can compare before overwriting
		PapyrusSyncManager.pullPosition(book.title, book.author, book.epubIdentifier || null, function(remote) {
			var positionToSave = localPos;

			if (remote && typeof remote.position === 'number' && remote.position > localPos) {
				self.log("Sync: remote position " + remote.position + " is ahead — jumping");
				self.$.reader.goToLocation(remote.position);
				positionToSave = remote.position;
			} else if (remote) {
				self.log("Sync: local position " + localPos + " is current");
			} else {
				self.log("Sync: no remote data yet — will create sync file");
			}

			// Step 2: always push (creates file on first sync, updates on subsequent)
			PapyrusSyncManager.pushPosition(book.title, book.author, book.epubIdentifier || null, positionToSave, [], function(ok, pushStatus) {
				self._syncInProgress = false;
				if (!ok) {
					var errMsg = pushStatus === 0   ? "Could not reach sync server." :
					             pushStatus === 423 ? "Sync file is locked by another app.\nWait a moment and try again." :
					                                 "Sync error (HTTP " + pushStatus + ").";
					self.log("Sync: push failed — " + errMsg);
					self.showSyncStatus(errMsg);
					return;
				}
				// Show result
				if (remote && remote.position > localPos) {
					self.showSyncStatus("Jumped to further position\nfrom another device.");
				} else {
					self.showSyncStatus("Position synced!");
				}
			});
		});
	},

	showSyncStatus: function(message) {
		this.$.syncStatusText.setContent(message);
		this.$.syncStatusPopup.openAtCenter();
	},

	closeSyncStatus: function() {
		this.$.syncStatusPopup.close();
	},

	handleLocalPositionUpdated: function(inSender, position) {
		// Advance the high-water mark and persist it to localStorage on EVERY page
		// turn — not just on exit.  saveReadingPosition() runs only on clean exit /
		// window deactivate, and (a) those handlers do not reliably fire when the
		// app card is swiped away on webOS, and (b) its guard compares against the
		// value we set here, so it can never re-persist forward progress.  Writing
		// here makes the furthest-read position durable regardless of connectivity
		// or whether an exit handler ever fires.  Guarded by ">" so backward
		// navigation (search / TOC jumps) never lowers the saved position.
		if (this.currentBook && position > (this.currentBook.locationsCompleted || 0)) {
			this.currentBook.locationsCompleted = position;
			this.currentBook.lastAccessed = Date.now();
			this.updateBookInLibrary(this.currentBook);
			this.maybeBackgroundSync();
		}
	},

	// Tunables for the in-session background sync push.
	SYNC_PUSH_EVERY_N_TURNS: 5,
	SYNC_PUSH_MIN_INTERVAL_MS: 30000,

	/**
	 * Best-effort server push while reading, so a mid-session app kill (swipe-away,
	 * tab close) does not strand the WebDAV server at a stale position until the
	 * next clean exit.  Local persistence already happens every page turn
	 * (handleLocalPositionUpdated); this only governs the network push.
	 *
	 * Fires at most once per SYNC_PUSH_EVERY_N_TURNS forward page turns AND never
	 * more often than SYNC_PUSH_MIN_INTERVAL_MS apart.  The time floor means
	 * rapidly flipping through pages to find something (many turns in a few
	 * seconds) does not hammer the server or trip ownCloud 423 locks (see fix #18).
	 */
	maybeBackgroundSync: function() {
		this._turnsSincePush = (this._turnsSincePush || 0) + 1;
		if (this._turnsSincePush < this.SYNC_PUSH_EVERY_N_TURNS) return;
		this._turnsSincePush = 0;

		var now = Date.now();
		if (this._lastBgPushTime && (now - this._lastBgPushTime) < this.SYNC_PUSH_MIN_INTERVAL_MS) return;
		this._lastBgPushTime = now;

		var book = this.currentBook;
		this.log("Sync: background push at position=" + (book.locationsCompleted || 0));
		PapyrusSyncManager.pushPosition(book.title, book.author, book.epubIdentifier || null, book.locationsCompleted || 0, []);
	},

	// ========================================
	// UI HELPERS
	// ========================================

	showSettings: function() {
		if (this.$.settingsPopup) {
			this.$.settingsPopup.openAtCenter();
		}
	},

	handleSettingsClosed: function() {
		// Re-apply screen timeout in case keepScreenOnReading was toggled while reading
		if (this.currentBook) {
			this.disableDim();
			// Two-page layout may have been toggled while reading
			if (this.$.reader) this.$.reader.handleLayoutSettingsChanged();
		}
	},

	showAbout: function() {
		var version = "1.4.0";
		try {
			var appInfo = enyo.fetchAppInfo();
			if (appInfo && appInfo.version) {
				version = appInfo.version;
			}
		} catch (e) {}

		this.$.versionText.setContent($L("Version: ") + version + " (build v220)");
		this.$.aboutPopup.openAtCenter();
	},

	dismissAbout: function() {
		this.$.aboutPopup.close();
	},

	showError: function(title, message) {
		this.$.errorTitle.setContent(title || $L("Error"));
		this.$.errorDescription.setContent(message || $L("An error occurred."));
		this.$.errorPopup.openAtCenter();
	},

	dismissErr: function() {
		this.$.errorPopup.close();
	},

	// ========================================
	// WINDOW EVENTS
	// ========================================

	windowActivatedHandler: function() {
		this.log("Window activated");
		if (this.$.reader && this.currentBook) {
			this.disableDim();
		}
	},

	windowDeactivatedHandler: function() {
		this.log("Window deactivated");
		this.enableDim();
		// Save reading position when app is deactivated
		this.saveReadingPosition();
	},

	handleWindowRotated: function() {
		if (this.$.reader) {
			this.$.reader.handleWindowRotated();
		}
	},

	// ========================================
	// SCREEN DIMMING
	// ========================================

	isKeepScreenOnReadingEnabled: function() {
		try {
			var settings = JSON.parse(localStorage.getItem("ereader_settings") || "{}");
			return settings.keepScreenOnReading === true;
		} catch (e) {
			this.log("Error reading screen timeout setting: " + e);
			return false;
		}
	},

	disableDim: function() {
		if (!this.isKeepScreenOnReadingEnabled()) {
			this.enableDim();
			return;
		}
		if (window.PalmSystem && this.$.DimService) {
			try {
				this.$.DimService.call({blockScreenTimeout: true});
			} catch (e) {
				this.log("Error disabling dim: " + e);
			}
		} else {
			enyo.windows.setWindowProperties(window, {blockScreenTimeout: true});
		}
	},

	enableDim: function() {
		if (window.PalmSystem && this.$.DimService) {
			try {
				this.$.DimService.call({blockScreenTimeout: false});
			} catch (e) {
				this.log("Error enabling dim: " + e);
			}
		} else {
			enyo.windows.setWindowProperties(window, {blockScreenTimeout: false});
		}
	},

	// ========================================
	// APP RELAUNCH
	// ========================================

	relaunchHandler: function(params) {
		this.log("App relaunched with params: " + JSON.stringify(params));

		if (params && params.target) {
			// Handle opening an ePub file directly
			if (params.target.indexOf(".epub") !== -1) {
				this.importEpubFile(params.target);
			}
		}
	},

	// ========================================
	// UTILITY
	// ========================================

	currentBookChanged: function() {
		// Update slideout panel with current book
		if (this.$.slideoutContents && this.currentBook) {
			this.$.slideoutContents.setCurrentBook(this.currentBook);
		}
	},

	storedSearchTextChanged: function() {
		// Sync search text between views
	},

	blank: function() {
		// Empty callback
	}
});
