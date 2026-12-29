(function initSession(global) {
  // profileId 来源：选课页 URL 上的 electionProfile.id
  // 例：…/eams/stdElectCourse!defaultPage.action?electionProfile.id=11434
  // 学生进入选课轮次后浏览器地址栏会自动带上该参数，无需手填。
  var PROFILE_ID_KEYS = ["electionProfile.id", "profileId"];

  function getProfileId() {
    var search = global.location ? global.location.search : "";
    if (search) {
      var params = new URLSearchParams(search);
      for (var i = 0; i < PROFILE_ID_KEYS.length; i += 1) {
        var v = params.get(PROFILE_ID_KEYS[i]);
        if (v && /^\d+$/.test(v)) return v;
      }
    }

    // 兜底：整页 HTML 里搜一次（部分跳转后 URL 参数可能丢失）。
    var html = document.documentElement ? document.documentElement.innerHTML : "";
    var m = html.match(/electionProfile\.id=(\d+)/);
    if (m) return m[1];
    m = html.match(/profileId=(\d+)/);
    if (m) return m[1];

    return null;
  }

  // 同源请求会自动携带登录 Cookie，故插件无需用户粘贴 Cookie。
  function getText(url, timeoutMs) {
    var options = { credentials: "include" };
    if (timeoutMs && global.AbortSignal && global.AbortSignal.timeout) {
      options.signal = global.AbortSignal.timeout(timeoutMs);
    }
    return fetch(url, options).then(function (resp) {
      if (!resp.ok) throw new Error("请求失败 " + resp.status + " " + url);
      return resp.text();
    });
  }

  global.MYRatingSession = {
    PROFILE_ID_KEYS: PROFILE_ID_KEYS,
    getProfileId: getProfileId,
    getText: getText
  };
})(window);
