(function initOpenRating(global) {
  var RATING_BASE = "https://sufe.myrating.cn";
  var INDEX_URL = RATING_BASE + "/index.php";
  var RESULTS_URL = RATING_BASE + "/Detail/results.php";
  var DETAIL_URL = RATING_BASE + "/Detail/tsearch.php";

  var GET_QUERY_KEYS = ["searchterm"];
  var POST_FIELD = "searchterm";

  function buildGetCandidates(teacherName) {
    return GET_QUERY_KEYS.map(function (key) {
      var url = new URL(RESULTS_URL);
      url.searchParams.set(key, teacherName);
      return url.toString();
    });
  }

  function openRating(teacherName, strategy) {
    var cleaned = String(teacherName || "").trim();
    if (!cleaned) return;

    if (strategy === "index") {
      var indexUrl = new URL(INDEX_URL);
      indexUrl.searchParams.set("teacher", cleaned);
      global.open(indexUrl.toString(), "_blank", "noopener");
      return;
    }

    if (strategy === "post") {
      submitSearchByPost(cleaned);
      return;
    }

    // Default: GET first. If target ignores query string, user still lands on results page.
    var candidates = buildGetCandidates(cleaned);
    global.open(candidates[0], "_blank", "noopener");
  }

  function submitSearchByPost(teacherName) {
    var form = document.createElement("form");
    form.method = "POST";
    form.action = RESULTS_URL;
    form.target = "_blank";
    form.style.display = "none";

    var input = document.createElement("input");
    input.type = "hidden";
    input.name = POST_FIELD;
    input.value = teacherName;
    form.appendChild(input);

    document.body.appendChild(form);
    form.submit();
    form.remove();
  }

  global.MYRatingOpen = {
    INDEX_URL: INDEX_URL,
    RESULTS_URL: RESULTS_URL,
    DETAIL_URL: DETAIL_URL,
    buildGetCandidates: buildGetCandidates,
    openRating: openRating,
    submitSearchByPost: submitSearchByPost
  };
})(window);
