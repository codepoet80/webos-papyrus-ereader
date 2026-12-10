/*
 * Enyo's flex boxes as real CSS flexbox in a modern browser (with flexbox.css).
 *
 * In a browser that has flexbox, flexbox.css lays Enyo's boxes out with it, so the
 * -webkit-box properties Enyo writes are ignored there. FlexLayout therefore also writes the
 * standard properties: justify-content and align-items for pack and align, and flex-grow for
 * each flexed child, with no 0px width or height. The TouchPad's WebKit and every modern
 * browser then give a flexed child the same share. Papyrus's layouts were built and checked
 * this way on iOS Safari, Android Chrome and desktop browsers.
 *
 * This replaces flowExtent, over Lunacy's -webkit-box patches in the SDK's Enyo (0003, 0004,
 * 0006, and 0010's flex-basis clean-up, which is kept). Those fix how Chromium lays out
 * -webkit-box, which is not what these boxes are here.
 *
 * Not on webOS or in Lunacy (window.PalmSystem): there the app runs the OS's own Enyo and
 * -webkit-box, as it always has.
 *
 * Until 2026-12 this was edited into app/enyo/build/enyo-build.js. Whether the SDK should do
 * the same is an open question (webOS-SDK-Redux PR #6).
 */
(function () {
	if (window.PalmSystem || !window.enyo || !enyo.FlexLayout) { return; }

	var PACK = {start: "flex-start", end: "flex-end", center: "center", justify: "space-between"};
	var ALIGN = {start: "flex-start", end: "flex-end", center: "center", stretch: "stretch", baseline: "baseline"};

	var flow = enyo.FlexLayout.prototype.flow;
	enyo.FlexLayout.prototype.flow = function (inContainer) {
		var s = inContainer.domStyles, pack = inContainer.pack || this.pack, align = inContainer.align || this.align;
		s["justify-content"] = PACK[pack] || pack;
		s["align-items"] = ALIGN[align] || align;
		return flow.apply(this, arguments);
	};

	enyo.FlexLayout.prototype.flowExtent = function (inControls, inExtent, inExtentNick) {
		for (var i = 0, c, s, f; (c = inControls[i]); i++) {
			f = this.calcControlFlex(c, inExtent, inExtentNick);
			s = c.domStyles;
			s[this.prefix + "-box-flex"] = f;
			s["flex-grow"] = f;
			if (f && enyo.isMoz && inExtent == "height" && this.align == "stretch") {
				s.width = "100%";
			}
			if (!f && s["flex-basis"]) { delete s["flex-basis"]; }
		}
	};
})();
