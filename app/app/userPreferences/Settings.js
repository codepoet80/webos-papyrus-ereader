/**
 * ereader.userPreferences.Settings - Settings popup
 *
 * Simplified version without Amazon account management.
 */
enyo.kind({
	name: "ereader.userPreferences.Settings",
	kind: "Popup",
	scrim: true,
	lazy: false,
	className: "settingsBox",
	width: "400px",
	style: "padding: 20px; height: 560px;",
	components: [
		{kind: "VFlexBox", style: "height: 100%;", components: [
			{content: $L("Settings"), className: "loginFormTitle"},
			{kind: "Scroller", name: "scroller", style: "height: 450px;", components: [
				{kind: "VFlexBox", components: [
					{kind: "RowGroup", components: [
						{kind: "HFlexBox", components: [
							{content: $L("Basic reading mode"), flex: 1},
							{kind: "ToggleButton", name: "animBtn", state: false, onChange: "saveAnimationChange"},
						]},
						{content: $L("Simplified page turning and other animations"), className: "loginFormDescription"},
					]},
					{kind: "RowGroup", components: [
						{kind: "HFlexBox", components: [
							{content: $L("Keep screen on while reading"), flex: 1},
							{kind: "ToggleButton", name: "keepScreenOnBtn", state: false, onChange: "saveKeepScreenOnChange"},
						]},
					]},
					{kind: "RowGroup", components: [
						{kind: "HFlexBox", components: [
							{content: $L("Volume buttons turn pages"), flex: 1},
							{kind: "ToggleButton", name: "volumeKeysBtn", state: false, onChange: "saveVolumeKeysChange"},
						]},
						{content: $L("This feature works best when audio is muted."), className: "loginFormDescription"},
					]},
					{kind: "RowGroup", components: [
						{kind: "HFlexBox", components: [
							{content: $L("Apply chapter breaks"), flex: 1},
							{kind: "ToggleButton", name: "chapterBreaksBtn", state: true, onChange: "saveChapterBreaksChange"},
						]},
						{content: $L("Start each chapter on a new page."), className: "loginFormDescription"},
					]},
					{kind: "RowGroup", components: [
						{kind: "HFlexBox", components: [
							{content: $L("Two-page layout"), flex: 1},
							{kind: "ToggleButton", name: "twoPageBtn", state: false, onChange: "saveTwoPageChange"},
						]},
						{content: $L("Show two pages side by side on wide screens, like an open book."), className: "loginFormDescription"},
					]},
					{kind: "RowGroup", components: [
						{kind: "HFlexBox", components: [
							{content: $L("Default theme"), flex: 1},
							{kind: "ListSelector", name: "themeSelector", onChange: "saveThemeChange", items: [
								{caption: $L("White"), value: 0},
								{caption: $L("Sepia"), value: 1},
								{caption: $L("Black"), value: 2}
							]}
						]},
					]},
					{kind: "RowGroup", components: [
						{kind: "HFlexBox", components: [
							{content: $L("Default font"), flex: 1},
							{kind: "ListSelector", name: "fontSelector", onChange: "saveFontChange", items: [
								{caption: $L("Georgia"), value: 0},
								{caption: $L("Verdana"), value: 1}
							]}
						]},
					]},
					{kind: "RowGroup", components: [
						{kind: "HFlexBox", components: [
							{content: $L("Default font size"), flex: 1},
							{kind: "ListSelector", name: "fontSizeSelector", onChange: "saveFontSizeChange", items: [
								{caption: $L("Small (14)"), value: 14},
								{caption: $L("Medium (18)"), value: 18},
								{caption: $L("Large (22)"), value: 22},
								{caption: $L("Extra Large (26)"), value: 26}
							]}
						]},
					]},
					{kind: "RowGroup", style: "margin-top: 20px;", components: [
						{kind: "Button", content: $L("Clear Library"), className: "enyo-button-negative", onclick: "confirmClearLibrary"},
					]},
					{kind: "RowGroup", components: [
						{kind: "HFlexBox", components: [
							{content: $L("Enable AI Features"), flex: 1},
							{kind: "ToggleButton", name: "aiFeaturesBtn", state: false, onChange: "saveAIFeaturesChange"},
						]},
						{name: "aiDesc", content: "", className: "loginFormDescription"},
					]},
					{kind: "RowGroup", components: [
						{kind: "HFlexBox", components: [
							{content: $L("Sync reading position"), flex: 1},
							{kind: "ToggleButton", name: "syncEnabledBtn", state: false, onChange: "saveSyncEnabled"},
						]},
						{name: "syncDesc", content: $L("Syncs your furthest read position via WebDAV"), className: "loginFormDescription"},
						{kind: "HFlexBox", style: "margin-top: 6px;", components: [
							{content: $L("Sync using"), flex: 1},
							{kind: "ListSelector", name: "syncModeSelector", onChange: "saveSyncMode", items: [
								{caption: $L("webOS Account"), value: "account"},
								{caption: $L("WebDAV server"), value: "webdav"}
							]}
						]},
					]},
					{kind: "RowGroup", name: "syncUrlRow", components: [
						{content: $L("WebDAV URL"), className: "loginFormDescription"},
						{kind: "Input", name: "syncUrlInput", hint: "https://server/remote.php/webdav", onchange: "saveSyncUrl", autocorrect:false, spellCheck: false, autoCapitalize: "lowercase", autoComplete: false},
					]},
					{kind: "RowGroup", name: "syncUserRow", components: [
						{name: "syncUserLabel", content: $L("Username"), className: "loginFormDescription"},
						{kind: "Input", name: "syncUserInput", hint: "username", onchange: "saveSyncUser", autocorrect: false, spellCheck: false, autoCapitalize: "lowercase", autoComplete: false},
					]},
					{kind: "RowGroup", name: "syncPassRow", components: [
						{content: $L("Password"), className: "loginFormDescription"},
						{kind: "PasswordInput", name: "syncPassInput", hint: "password", onchange: "saveSyncPass"},
					]},
					{kind: "RowGroup", components: [
						{kind: "HFlexBox", components: [
							{kind: "Button", flex: 1, content: $L("Test Connection"), onclick: "testSyncConnection"},
							{name: "syncStatus", content: "", flex: 2, style: "padding: 8px; font-size: 13px;"},
						]},
					]},
				]},
			]},
			{kind: "HFlexBox", style: "margin-top: 10px;", components: [
				{kind: "Button", flex: 1, content: $L("OK"), className: "enyo-button-dark", onclick: "saveAndClose"}
			]},
		]},
		{kind: "Popup", name: "confirmPopup", scrim: true, components: [
			{content: $L("Are you sure you want to clear your library? This will remove all books and annotations."), style: "width: 300px; margin: 10px; word-wrap: break-word;"},
			{kind: "HFlexBox", flex: 1, components: [
				{kind: "Button", flex: 1, content: $L("Clear"), onclick: "clearLibrary", className: "enyo-button-dark"},
				{kind: "Button", flex: 1, content: $L("Cancel"), onclick: "dismissConfirmPopup", className: "enyo-button-light"}
			]}
		]}
	],

	create: function() {
		this.inherited(arguments);
		// Platform-specific hint under the AI toggle: webOS hands off to the
		// installed Claude Chat app; PWA/desktop opens the claude.ai website.
		this.$.aiDesc.setContent(window.PalmSystem
			? $L("Some features require the separate Claude Chat app — find it in the App Catalog.")
			: $L("Some features open the current page for discussion at claude.ai."));
		this.loadSettings();
	},

	// The popup is 400x560 inside 20px padding and a 24px border: wider than a
	// phone (360px) and taller than a phone held sideways. Anything wider than
	// the screen also makes Chrome grow the page past the screen, so a swipe
	// slides the whole app around. Shrink it to fit, giving the list whatever
	// the title and OK button leave. TouchPad and desktop keep the full size.
	FULL_WIDTH: 400,
	FULL_HEIGHT: 560,
	FULL_SCROLLER: 450,
	FIXED_ROWS: 80,       // title (24) + OK row (42 + 10 margin), and a little air
	CHROME: 48,           // border, both sides (padding falls inside the width)
	SCREEN_MARGIN: 12,    // gap left at each screen edge

	fitToScreen: function() {
		var room = this.CHROME + 2 * this.SCREEN_MARGIN;
		var w = Math.min(this.FULL_WIDTH, window.innerWidth - room);
		var h = Math.min(this.FULL_HEIGHT, window.innerHeight - room);
		var scroller = Math.max(80, Math.min(this.FULL_SCROLLER, h - this.FIXED_ROWS));
		this.applyStyle("width", w + "px");
		this.applyStyle("height", h + "px");
		this.$.scroller.applyStyle("height", scroller + "px");
	},

	openAtCenter: function() {
		this.fitToScreen();
		this.inherited(arguments);
		this.$.scroller.resized();
		this.loadSettings();
	},

	resizeHandler: function() {
		if (this.isOpen) {
			this.fitToScreen();
			this.$.scroller.resized();
		}
		this.inherited(arguments);
	},

	loadSettings: function() {
		try {
			var settings = JSON.parse(localStorage.getItem("ereader_settings") || "{}");
			this.$.animBtn.setState(settings.basicReadingMode || false);
			this.$.themeSelector.setValue(settings.currentTheme || 0);
			this.$.fontSelector.setValue(settings.currentFontType || 0);
			this.$.fontSizeSelector.setValue(settings.currentFontSize || 18);
			this.$.volumeKeysBtn.setState(settings.volumeKeyPageTurn || false);
			this.$.chapterBreaksBtn.setState(settings.chapterPageBreaks !== false);
			this.$.twoPageBtn.setState(settings.twoPageLayout === true);
			this.$.keepScreenOnBtn.setState(settings.keepScreenOnReading || false);
			this.$.aiFeaturesBtn.setState(settings.enableAIFeatures || false);
			this.$.syncEnabledBtn.setState(settings.syncEnabled || false);
			this.$.syncModeSelector.setValue(settings.syncMode || "webdav");
			this.$.syncUrlInput.setValue(settings.syncUrl || "");
			this.$.syncUserInput.setValue(settings.syncUser || "");
			this.$.syncPassInput.setValue(settings.syncPass || "");
			this.$.syncStatus.setContent("");
			this.updateSyncModeUI();
		} catch (e) {
			this.log("Error loading settings: " + e);
		}
	},

	saveSettings: function(key, value) {
		try {
			var settings = JSON.parse(localStorage.getItem("ereader_settings") || "{}");
			settings[key] = value;
			localStorage.setItem("ereader_settings", JSON.stringify(settings));
		} catch (e) {
			this.log("Error saving settings: " + e);
		}
	},

	saveAnimationChange: function() {
		this.saveSettings("basicReadingMode", this.$.animBtn.getState());
	},

	saveThemeChange: function(inSender) {
		this.saveSettings("currentTheme", inSender.getValue());
	},

	saveFontChange: function(inSender) {
		this.saveSettings("currentFontType", inSender.getValue());
	},

	saveFontSizeChange: function(inSender) {
		this.saveSettings("currentFontSize", inSender.getValue());
	},

	saveVolumeKeysChange: function() {
		this.saveSettings("volumeKeyPageTurn", this.$.volumeKeysBtn.getState());
	},

	saveChapterBreaksChange: function() {
		this.saveSettings("chapterPageBreaks", this.$.chapterBreaksBtn.getState());
	},

	saveTwoPageChange: function() {
		this.saveSettings("twoPageLayout", this.$.twoPageBtn.getState());
	},

	saveKeepScreenOnChange: function() {
		this.saveSettings("keepScreenOnReading", this.$.keepScreenOnBtn.getState());
	},

	saveAIFeaturesChange: function() {
		this.saveSettings("enableAIFeatures", this.$.aiFeaturesBtn.getState());
	},

	saveAndClose: function() {
		// Flush text input values before closing (onchange may not fire if OK tapped immediately)
		this.saveSettings("syncUrl",  this.$.syncUrlInput.getValue().trim());
		this.saveSettings("syncUser", this.$.syncUserInput.getValue().trim());
		this.saveSettings("syncPass", this.$.syncPassInput.getValue().trim());
		// Account mode also syncs reader prefs — push the ones just saved.
		PapyrusSyncManager.pushSettings();
		this.close();
	},

	saveSyncEnabled: function() {
		this.saveSettings("syncEnabled", this.$.syncEnabledBtn.getState());
	},

	saveSyncMode: function(inSender) {
		this.saveSettings("syncMode", inSender.getValue());
		this.$.syncStatus.setContent("");
		this.updateSyncModeUI();
	},

	// Show only the fields the selected backend needs. Account mode on a webOS
	// device reuses the device's webOS Account sign-in, so no fields at all;
	// account mode in a browser needs the account email + password once.
	updateSyncModeUI: function() {
		var mode = this.$.syncModeSelector.getValue();
		var onDevice = !!window.PalmSystem;
		var webdav = (mode === "webdav");
		this.$.syncUrlRow.setShowing(webdav);
		this.$.syncUserRow.setShowing(webdav || !onDevice);
		this.$.syncPassRow.setShowing(webdav || !onDevice);
		this.$.syncUserLabel.setContent(webdav ? $L("Username") : $L("webOS Account email"));
		this.$.syncDesc.setContent(webdav
			? $L("Syncs your furthest read position via WebDAV")
			: (onDevice
				? $L("Syncs settings and positions via this device's webOS Account")
				: $L("Syncs settings and positions via your webOS Account")));
	},

	saveSyncUrl: function() {
		this.saveSettings("syncUrl", this.$.syncUrlInput.getValue().trim());
	},

	saveSyncUser: function() {
		this.saveSettings("syncUser", this.$.syncUserInput.getValue());
	},

	saveSyncPass: function() {
		this.saveSettings("syncPass", this.$.syncPassInput.getValue());
	},

	testSyncConnection: function() {
		var url  = this.$.syncUrlInput.getValue();
		var user = this.$.syncUserInput.getValue();
		var pass = this.$.syncPassInput.getValue();
		this.$.syncStatus.setContent("Testing...");
		var self = this;
		if (this.$.syncModeSelector.getValue() === "account") {
			PapyrusSyncManager.testAccount(user.trim(), pass, function(ok, msg) {
				self.$.syncStatus.setContent(ok ? msg : ("Failed: " + (msg || "unknown error")));
			});
			return;
		}
		PapyrusSyncManager.testConnection(url, user, pass, function(ok, err) {
			self.$.syncStatus.setContent(ok ? "Connected!" : ("Failed: " + (err || "unknown error")));
		});
	},

	confirmClearLibrary: function() {
		this.$.confirmPopup.openAtCenter();
	},

	dismissConfirmPopup: function() {
		this.$.confirmPopup.close();
	},

	clearLibrary: function() {
		this.$.confirmPopup.close();
		this.close();  // Close settings popup
		try {
			localStorage.removeItem("ereader_library");
			localStorage.removeItem("ereader_annotations");
			localStorage.removeItem("ereader_categories");
			// Notify the app to refresh and rescan for books
			if (window.EReaderApp && window.EReaderApp.refreshLibrary) {
				window.EReaderApp.refreshLibrary();
			}
		} catch (e) {
			this.log("Error clearing library: " + e);
		}
	}
});
