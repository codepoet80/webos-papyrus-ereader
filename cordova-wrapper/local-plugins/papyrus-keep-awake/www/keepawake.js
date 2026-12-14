var exec = require('cordova/exec');

// window.PapyrusKeepAwake.set(true|false[, success, error])
module.exports = {
    set: function (on, success, error) {
        exec(success || function () {}, error || function () {},
             'PapyrusKeepAwake', on ? 'keepAwake' : 'allowSleep', []);
    }
};
