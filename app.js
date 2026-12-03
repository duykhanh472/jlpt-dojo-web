/* JLPT Dojo - single classic-script runtime.
 *
 * ES3/ES5 only. No modules, no bundler, no npm, no fetch, no promises,
 * no arrow functions, no template literals, no modern declarations,
 * no optional chaining.
 *
 * This file contains two parts:
 *   1. The legacy core helpers, inlined so index.html only needs one
 *      <script src="./app.js"></script> tag.
 *   2. The ported application: state, i18n, data loader, hash router and views.
 */
(function (window) {
  'use strict';

  var memoryStore = {};
  var storageEnabled = null;

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function bindEvent(element, eventName, handler) {
    if (!element || typeof handler !== 'function') {
      return null;
    }

    var wrapped = function (event) {
      return handler.call(element, event || window.event);
    };

    if (element.addEventListener) {
      element.addEventListener(eventName, wrapped, false);
    } else if (element.attachEvent) {
      element.attachEvent('on' + eventName, wrapped);
    } else {
      element['on' + eventName] = wrapped;
    }

    return wrapped;
  }

  function clearChildren(element) {
    if (!element) {
      return element;
    }
    while (element.firstChild) {
      element.removeChild(element.firstChild);
    }
    return element;
  }

  function parseJSON(text) {
    if (!window.JSON || typeof window.JSON.parse !== 'function') {
      throw new Error('JSON.parse is not available in this browser.');
    }
    return window.JSON.parse(text);
  }

  function stringifyJSON(value) {
    if (!window.JSON || typeof window.JSON.stringify !== 'function') {
      throw new Error('JSON.stringify is not available in this browser.');
    }
    return window.JSON.stringify(value);
  }

  /* Callback-based JSON loader built on XMLHttpRequest.
   * callback(error, data) - error is null on success.
   */
  function loadJSON(url, callback) {
    if (typeof callback !== 'function') {
      callback = function () {};
    }

    var xhr = null;
    var status = 0;
    var finished = false;

    function finish(error, data) {
      if (finished) {
        return;
      }
      finished = true;
      callback(error, data);
    }

    if (typeof window.XMLHttpRequest !== 'undefined') {
      try {
        xhr = new window.XMLHttpRequest();
      } catch (nativeXhrError) {
        xhr = null;
      }
    }

    if (!xhr && window.ActiveXObject) {
      try {
        xhr = new window.ActiveXObject('Microsoft.XMLHTTP');
      } catch (activeXError) {
        xhr = null;
      }
    }

    if (!xhr) {
      finish(new Error('XMLHttpRequest is not available in this browser.'), null);
      return null;
    }

    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) {
        return;
      }

      status = 0;
      try {
        status = xhr.status;
      } catch (statusError) {
        finish(statusError, null);
        return;
      }
      /* IE9 can report 1223 for a 204 response. */
      if (status === 1223) {
        status = 204;
      }

      if ((status >= 200 && status < 300) || status === 304 ||
          (status === 0 && xhr.responseText)) {
        var data = null;
        try {
          data = parseJSON(xhr.responseText);
        } catch (parseError) {
          finish(new Error('Invalid JSON from ' + url + ': ' + String(parseError)), null);
          return;
        }
        finish(null, data);
        return;
      }

      finish(new Error('HTTP ' + status + ' while loading ' + url), null);
    };

    try {
      xhr.open('GET', url, true);
      if (xhr.setRequestHeader) {
        xhr.setRequestHeader('Accept', 'application/json');
      }
      xhr.send(null);
    } catch (requestError) {
      finish(requestError, null);
    }

    return xhr;
  }

  function canUseStorage() {
    if (storageEnabled !== null) {
      return storageEnabled;
    }

    try {
      var testKey = '__jlpt_storage_test__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      storageEnabled = true;
    } catch (storageError) {
      storageEnabled = false;
    }

    return storageEnabled;
  }

  function getItem(key) {
    var value = null;

    if (canUseStorage()) {
      try {
        value = window.localStorage.getItem(key);
      } catch (readError) {
        storageEnabled = false;
        value = null;
      }
    }

    if (value === null && hasOwn(memoryStore, key)) {
      value = memoryStore[key];
    }

    return value;
  }

  function setItem(key, value) {
    var stringValue = String(value);
    var persisted = false;

    memoryStore[key] = stringValue;

    if (canUseStorage()) {
      try {
        window.localStorage.setItem(key, stringValue);
        persisted = true;
      } catch (writeError) {
        storageEnabled = false;
      }
    }

    return persisted;
  }

  function removeItem(key) {
    if (hasOwn(memoryStore, key)) {
      delete memoryStore[key];
    }

    if (canUseStorage()) {
      try {
        window.localStorage.removeItem(key);
        return true;
      } catch (removeError) {
        storageEnabled = false;
      }
    }

    return false;
  }

  function isPersistent() {
    return canUseStorage();
  }

  function now() {
    return Date.now ? Date.now() : new Date().getTime();
  }

  /* IE8 and older do not have Date.now(). */
  if (!Date.now) {
    Date.now = function () {
      return new Date().getTime();
    };
  }

  window.JLPTLegacy = {
    version: '1.0.0',
    bindEvent: bindEvent,
    clearChildren: clearChildren,
    loadJSON: loadJSON,
    parseJSON: parseJSON,
    stringifyJSON: stringifyJSON,
    storage: {
      getItem: getItem,
      setItem: setItem,
      removeItem: removeItem,
      isPersistent: isPersistent
    },
    now: now
  };
}(window));

/* ======================================================================
 * Application runtime
 * ==================================================================== */
(function (window, document) {
  'use strict';

  var Legacy = window.JLPTLegacy;
  var bindEvent = Legacy.bindEvent;
  var clearChildren = Legacy.clearChildren;
  var parseJSON = Legacy.parseJSON;
  var stringifyJSON = Legacy.stringifyJSON;

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  var LEVELS = ['N1', 'N2', 'N3'];
  var SECTIONS = ['vocabulary', 'grammar', 'reading', 'listening'];
  var DATA = 'data/';

  /* ---------- small ES3-safe helpers ---------- */

  function isArray(value) {
    return Object.prototype.toString.call(value) === '[object Array]';
  }

  function indexOf(list, value) {
    var i;
    if (!list) {
      return -1;
    }
    for (i = 0; i < list.length; i += 1) {
      if (list[i] === value) {
        return i;
      }
    }
    return -1;
  }

  function contains(list, value) {
    return indexOf(list, value) >= 0;
  }

  function objectKeys(object) {
    var out = [];
    var key;
    if (!object) {
      return out;
    }
    for (key in object) {
      if (hasOwn(object, key)) {
        out.push(key);
      }
    }
    return out;
  }

  function extend(target, source) {
    var key;
    if (!target) {
      target = {};
    }
    if (!source) {
      return target;
    }
    for (key in source) {
      if (hasOwn(source, key)) {
        target[key] = source[key];
      }
    }
    return target;
  }

  function clone(object) {
    return extend({}, object);
  }

  function trim(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/^\s+/, '')
      .replace(/\s+$/, '');
  }

  function pad2(number) {
    var text = String(number);
    return text.length < 2 ? '0' + text : text;
  }

  function forEach(list, fn) {
    var i;
    if (!list) {
      return;
    }
    for (i = 0; i < list.length; i += 1) {
      fn(list[i], i);
    }
  }

  function filter(list, fn) {
    var out = [];
    var i;
    for (i = 0; i < list.length; i += 1) {
      if (fn(list[i], i)) {
        out.push(list[i]);
      }
    }
    return out;
  }

  function setText(node, value) {
    var text = value === null || value === undefined ? '' : String(value);
    if (!node) {
      return;
    }
    if ('textContent' in node) {
      node.textContent = text;
    } else {
      node.innerText = text;
    }
  }

  function addClass(node, name) {
    if (!node) {
      return;
    }
    if (!hasClass(node, name)) {
      node.className = trim(node.className + ' ' + name);
    }
  }

  function removeClass(node, name) {
    var parts;
    var out = [];
    var i;
    if (!node) {
      return;
    }
    parts = String(node.className || '').split(/\s+/);
    for (i = 0; i < parts.length; i += 1) {
      if (parts[i] && parts[i] !== name) {
        out.push(parts[i]);
      }
    }
    node.className = out.join(' ');
  }

  function hasClass(node, name) {
    var parts;
    var i;
    if (!node) {
      return false;
    }
    parts = String(node.className || '').split(/\s+/);
    for (i = 0; i < parts.length; i += 1) {
      if (parts[i] === name) {
        return true;
      }
    }
    return false;
  }

  function toggleClass(node, name, force) {
    var want = force === undefined ? !hasClass(node, name) : !!force;
    if (want) {
      addClass(node, name);
    } else {
      removeClass(node, name);
    }
    return want;
  }

  function removeNode(node) {
    if (node && node.parentNode) {
      node.parentNode.removeChild(node);
    }
  }

  function eventTarget(event) {
    event = event || window.event;
    return event && (event.target || event.srcElement);
  }

  function closestAttr(node, attr) {
    while (node && node.nodeType === 1) {
      if (node.getAttribute && node.getAttribute(attr)) {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function qsa(selector, root) {
    root = root || document;
    if (root.querySelectorAll) {
      try {
        return root.querySelectorAll(selector);
      } catch (error) {
        return [];
      }
    }
    return [];
  }

  function circled(number) {
    if (number > 20) {
      return String(number);
    }
    return String.fromCharCode(0x2460 + number - 1);
  }

  function optionMark(number) {
    return '(' + String(number) + ')';
  }

  function hasAnswered(questions, answers) {
    var i;
    for (i = 0; i < questions.length; i += 1) {
      if (answers[questions[i].id] === undefined) {
        return false;
      }
    }
    return true;
  }

  function findOption(options, optionId) {
    var i;
    for (i = 0; i < options.length; i += 1) {
      if (options[i].id === optionId) {
        return options[i];
      }
    }
    return null;
  }

  function optionText(option, fallback) {
    if (option && option.text !== null && option.text !== undefined) {
      return String(option.text);
    }
    return fallback;
  }

  function sessionLabel(session) {
    return String(session.year) + '.' + pad2(session.month);
  }

  function supportsAudio() {
    var audio = document.createElement('audio');
    return !!(audio && typeof audio.canPlayType === 'function');
  }

  function objectUrlApi() {
    if (window.URL && window.URL.createObjectURL && window.URL.revokeObjectURL) {
      return window.URL;
    }
    if (window.webkitURL && window.webkitURL.createObjectURL) {
      return window.webkitURL;
    }
    return null;
  }

  /* ---------- i18n ---------- */

  var LANGUAGES = [
    ['vi', 'TIẾNG VIỆT'],
    ['en', 'ENGLISH'],
    ['ja', '日本語']
  ];

  var DICT_EN = {
    'drill.checkPassage': 'Check passage',
    'drill.nextPassage': 'Next passage',
    'drill.answerAll': 'Answer every question first.',
    'drill.passageUnit': 'Passage',
    'listening.submit': 'Submit test',
    'listening.result': 'Result',
    'listening.answerAll': 'Answer all questions before submitting.',
    'listening.tracks': 'Drive tracks',
    'listening.track': 'Track',
    'listening.fullTest': 'Full listening test',
    'listening.openDrive': 'Open Drive link',
    'listening.audioFallback': 'Open audio in Google Drive / external player',
    'listening.audioUnsupported': 'This browser cannot play audio inline. Use the link below to open the track in an external player.',
    'listening.chooseLocal': 'Play a local audio file',
    'common.loading': 'Loading…',
    'common.error': 'Something went wrong.',
    'common.retry': 'Retry',
    'common.back': 'Back',
    'common.close': 'Close',
    'common.cancel': 'Cancel',
    'common.questions': 'questions',
    'common.of': 'of',
    'common.none': 'None',
    'common.open': 'Open',
    'nav.study': 'Study',
    'nav.exams': 'Exams',
    'nav.progress': 'Progress',
    'nav.settings': 'Settings',
    'section.vocabulary': 'Vocabulary',
    'section.grammar': 'Grammar',
    'section.reading': 'Reading',
    'section.listening': 'Listening',
    'home.title': 'Choose your training',
    'home.subtitle': 'Drill by question pattern, or take a timed mock exam.',
    'home.answered': 'answered',
    'home.review': 'Review',
    'home.practice': 'Practice',
    'home.shuffle': 'Random practice',
    'home.allDone': 'All questions in this pattern are answered.',
    'home.noQuestions': 'No questions available for this pattern.',
    'home.contentNote': 'Official JLPT questions 2010–2024. For personal study only.',
    'home.level': 'Level',
    'drill.normal': 'Practice',
    'drill.review': 'Review',
    'drill.shuffle': 'Shuffle',
    'drill.question': 'Question',
    'drill.check': 'Check answer',
    'drill.next': 'Next',
    'drill.finish': 'Finish',
    'drill.correct': 'Correct!',
    'drill.incorrect': 'Not quite',
    'drill.correctAnswer': 'Correct answer',
    'drill.showTranscript': 'Show transcript',
    'drill.hideTranscript': 'Hide transcript',
    'drill.passage': 'Passage',
    'drill.bookmark': 'Save',
    'drill.bookmarked': 'Saved',
    'drill.completed': 'Completed',
    'drill.completedNormal': 'All questions in this pattern are answered.',
    'drill.completedMistakes': 'No mistakes left in this pattern.',
    'drill.practiceMistakes': 'Practice mistakes',
    'drill.backHome': 'Back to study',
    'drill.noQuestions': 'No questions in this mode.',
    'drill.gated': 'Answer first to reveal the transcript.',
    'drill.batch': 'Batch',
    'drill.yourAnswer': 'Your answer',
    'drill.tapChoice': 'Choose an option, then check your answer.',
    'listening.title': 'Listening practice',
    'listening.selectExam': 'Choose an exam session',
    'listening.noListening': 'This session has no listening section.',
    'listening.noAudio': 'No audio loaded',
    'listening.chooseFile': 'Choose audio file',
    'listening.openDrive': 'Open Drive link',
    'listening.audioSource': 'Audio source',
    'listening.fileSource': 'Local file',
    'listening.driveSource': 'Google Drive',
    'listening.detach': 'Remove file',
    'listening.hint': 'Audio is not bundled. Pick a local file or open the Drive link. There are no per-question timestamps — seek manually.',
    'listening.backExams': 'Back to exams',
    'listening.audioMissing': 'Audio for image-based questions is unavailable; answers are for reference only.',
    'exams.title': 'Mock exams',
    'exams.subtitle': 'Take a timed exam by session.',
    'exams.sections': 'Sections',
    'exams.start': 'Start exam',
    'exams.partial': 'Partial practice — not a complete exam',
    'exams.minutes': 'min',
    'exams.submit': 'Submit exam',
    'exams.submitConfirm': 'Submit and finish? Unanswered questions count as wrong.',
    'exams.timeUp': 'Time is up',
    'exams.result': 'Result',
    'exams.score': 'Score',
    'exams.accuracy': 'Accuracy',
    'exams.duration': 'Duration',
    'exams.bySection': 'By section',
    'exams.review': 'Review answers',
    'exams.retake': 'Retake',
    'exams.backList': 'Back to exam list',
    'exams.noQuestions': 'No questions for the selected sections.',
    'exams.yourAnswer': 'Your answer',
    'exams.correctAnswer': 'Correct answer',
    'exams.unanswered': 'Unanswered',
    'exams.flag': 'Mark for review',
    'exams.flagged': 'Marked',
    'exams.questionNav': 'Questions',
    'exams.countDown': 'Time left',
    'exams.note': 'Partial sessions are labeled and timed approximately.',
    'progress.title': 'Progress',
    'progress.answered': 'Answered',
    'progress.correct': 'Correct',
    'progress.accuracy': 'Accuracy',
    'progress.bookmarked': 'Saved',
    'progress.mistakes': 'Mistakes',
    'progress.overview': 'Overview',
    'progress.noMistakes': 'No mistakes right now. Nice work!',
    'progress.noBookmarks': 'No saved questions yet.',
    'progress.practiceType': 'Practice this pattern',
    'progress.reviewType': 'Review mistakes',
    'progress.clearBookmarks': 'Clear all saved',
    'progress.totalQuestions': 'Total questions',
    'settings.title': 'Settings',
    'settings.language': 'Language',
    'settings.level': 'Active level',
    'settings.font': 'Text size',
    'settings.data': 'Your data',
    'settings.reset': 'Reset local data',
    'settings.resetConfirm': 'Delete all progress, bookmarks and audio files?',
    'settings.answered': 'Answered questions',
    'settings.bookmarks': 'Saved questions',
    'settings.mistakes': 'Current mistakes',
    'settings.memoryOnly': 'Storage is unavailable. Progress is kept only for this session.',
    'settings.sourceNote': 'Question data: JLPT Dojo dataset. Audio and images are not bundled.',
    'settings.about': 'About'
  };

  var DICT_VI = {
    'drill.checkPassage': 'Kiểm tra đoạn',
    'drill.nextPassage': 'Đoạn tiếp',
    'drill.answerAll': 'Hãy trả lời tất cả câu trước.',
    'drill.passageUnit': 'Đoạn bài',
    'listening.submit': 'Nộp bài',
    'listening.result': 'Kết quả',
    'listening.answerAll': 'Hãy trả lời tất cả câu trước khi nộp.',
    'listening.tracks': 'Các link Drive',
    'listening.track': 'Bài',
    'listening.fullTest': 'Luyện toàn phần nghe',
    'listening.openDrive': 'Mở link Drive',
    'listening.audioFallback': 'Mở audio trên Google Drive / trình phát ngoài',
    'listening.audioUnsupported': 'Trình duyệt này không phát audio trực tiếp. Hãy dùng link bên dưới để mở bài nghe bằng trình phát ngoài.',
    'listening.chooseLocal': 'Phát file audio local',
    'common.loading': 'Đang tải…',
    'common.error': 'Đã xảy ra lỗi.',
    'common.retry': 'Thử lại',
    'common.back': 'Quay lại',
    'common.close': 'Đóng',
    'common.cancel': 'Hủy',
    'common.questions': 'câu',
    'common.of': '/',
    'common.none': 'Không có',
    'common.open': 'Mở',
    'nav.study': 'Học',
    'nav.exams': 'Thi thử',
    'nav.progress': 'Tiến trình',
    'nav.settings': 'Cài đặt',
    'section.vocabulary': 'Từ vựng',
    'section.grammar': 'Ngữ pháp',
    'section.reading': 'Đọc hiểu',
    'section.listening': 'Nghe hiểu',
    'home.title': 'Chọn bài luyện tập',
    'home.subtitle': 'Luyện theo từng dạng câu, hoặc thi thử theo thời gian.',
    'home.answered': 'đã làm',
    'home.review': 'Ôn lại',
    'home.practice': 'Luyện tập',
    'home.shuffle': 'Luyện ngẫu nhiên',
    'home.allDone': 'Bạn đã làm hết câu trong dạng này.',
    'home.noQuestions': 'Dạng này hiện không có câu hỏi.',
    'home.contentNote': 'Câu hỏi JLPT chính thức 2010–2024. Chỉ dùng cho mục đích học tập cá nhân.',
    'home.level': 'Cấp độ',
    'drill.normal': 'Luyện tập',
    'drill.review': 'Ôn lại',
    'drill.shuffle': 'Xáo trộn',
    'drill.question': 'Câu',
    'drill.check': 'Kiểm tra đáp án',
    'drill.next': 'Câu tiếp',
    'drill.finish': 'Kết thúc',
    'drill.correct': 'Chính xác!',
    'drill.incorrect': 'Chưa đúng',
    'drill.correctAnswer': 'Đáp án đúng',
    'drill.showTranscript': 'Xem transcript',
    'drill.hideTranscript': 'Ẩn transcript',
    'drill.passage': 'Bài đọc',
    'drill.bookmark': 'Lưu',
    'drill.bookmarked': 'Đã lưu',
    'drill.completed': 'Hoàn thành',
    'drill.completedNormal': 'Bạn đã làm hết câu trong dạng này.',
    'drill.completedMistakes': 'Không còn câu sai trong dạng này.',
    'drill.practiceMistakes': 'Luyện câu sai',
    'drill.backHome': 'Về trang học',
    'drill.noQuestions': 'Không có câu hỏi cho chế độ này.',
    'drill.gated': 'Trả lời trước để xem transcript.',
    'drill.batch': 'Lượt',
    'drill.yourAnswer': 'Bạn chọn',
    'drill.tapChoice': 'Chọn một đáp án rồi kiểm tra.',
    'listening.title': 'Luyện nghe',
    'listening.selectExam': 'Chọn kỳ thi',
    'listening.noListening': 'Kỳ thi này không có phần nghe.',
    'listening.noAudio': 'Chưa có audio',
    'listening.chooseFile': 'Chọn file audio',
    'listening.openDrive': 'Mở link Drive',
    'listening.audioSource': 'Nguồn audio',
    'listening.fileSource': 'File local',
    'listening.driveSource': 'Google Drive',
    'listening.detach': 'Xóa file',
    'listening.hint': 'Audio không được đóng gói. Hãy chọn file local hoặc mở link Drive. Không có mốc thời gian theo câu — hãy tua thủ công.',
    'listening.backExams': 'Về danh sách thi',
    'listening.audioMissing': 'Audio cho câu có hình ảnh không có sẵn; đáp án chỉ để tham khảo.',
    'exams.title': 'Thi thử',
    'exams.subtitle': 'Thi theo thời gian từng kỳ thi.',
    'exams.sections': 'Các phần thi',
    'exams.start': 'Bắt đầu thi',
    'exams.partial': 'Bài tập một phần — không phải đề thi đầy đủ',
    'exams.minutes': 'phút',
    'exams.submit': 'Nộp bài',
    'exams.submitConfirm': 'Nộp bài và kết thúc? Câu chưa trả lời sẽ tính sai.',
    'exams.timeUp': 'Hết giờ',
    'exams.result': 'Kết quả',
    'exams.score': 'Điểm',
    'exams.accuracy': 'Độ chính xác',
    'exams.duration': 'Thời gian',
    'exams.bySection': 'Theo phần thi',
    'exams.review': 'Xem lại đáp án',
    'exams.retake': 'Thi lại',
    'exams.backList': 'Về danh sách thi',
    'exams.noQuestions': 'Không có câu hỏi cho các phần đã chọn.',
    'exams.yourAnswer': 'Bạn chọn',
    'exams.correctAnswer': 'Đáp án đúng',
    'exams.unanswered': 'Chưa trả lời',
    'exams.flag': 'Đánh dấu xem lại',
    'exams.flagged': 'Đã đánh dấu',
    'exams.questionNav': 'Câu hỏi',
    'exams.countDown': 'Thời gian còn lại',
    'exams.note': 'Các kỳ thi thiếu một phần được ghi nhãn và tính thời gian tương đối.',
    'progress.title': 'Tiến trình',
    'progress.answered': 'Đã làm',
    'progress.correct': 'Đúng',
    'progress.accuracy': 'Độ chính xác',
    'progress.bookmarked': 'Đã lưu',
    'progress.mistakes': 'Câu sai',
    'progress.overview': 'Tổng quan',
    'progress.noMistakes': 'Hiện không có câu sai. Tốt lắm!',
    'progress.noBookmarks': 'Bạn chưa lưu câu nào.',
    'progress.practiceType': 'Luyện dạng này',
    'progress.reviewType': 'Ôn câu sai',
    'progress.clearBookmarks': 'Xóa tất cả câu đã lưu',
    'progress.totalQuestions': 'Tổng số câu',
    'settings.title': 'Cài đặt',
    'settings.language': 'Ngôn ngữ',
    'settings.level': 'Cấp độ hiện tại',
    'settings.font': 'Cỡ chữ',
    'settings.data': 'Dữ liệu của bạn',
    'settings.reset': 'Đặt lại dữ liệu local',
    'settings.resetConfirm': 'Xóa toàn bộ tiến trình, câu đã lưu và file audio?',
    'settings.answered': 'Câu đã làm',
    'settings.bookmarks': 'Câu đã lưu',
    'settings.mistakes': 'Câu sai hiện tại',
    'settings.memoryOnly': 'Không dùng được bộ nhớ lâu dài. Tiến trình chỉ được giữ trong phiên này.',
    'settings.sourceNote': 'Dữ liệu câu hỏi: bộ JLPT Dojo. Audio và hình ảnh không được đóng gói.',
    'settings.about': 'Giới thiệu'
  };

  var DICT_JA = {
    'drill.checkPassage': '本文を確認',
    'drill.nextPassage': '次の本文へ',
    'drill.answerAll': 'すべての問題に答えてください。',
    'drill.passageUnit': '本文',
    'listening.submit': '提出する',
    'listening.result': '結果',
    'listening.answerAll': '提出する前にすべての問題に答えてください。',
    'listening.tracks': 'Drive リンク',
    'listening.track': 'トラック',
    'listening.fullTest': 'リスニング全体を練習',
    'listening.openDrive': 'Driveリンクを開く',
    'listening.audioFallback': 'Google Drive / 外部プレイヤーで音声を開く',
    'listening.audioUnsupported': 'このブラウザでは音声を直接再生できません。下のリンクから外部プレイヤーで開いてください。',
    'listening.chooseLocal': 'ローカル音声ファイルを再生',
    'common.loading': '読み込み中…',
    'common.error': 'エラーが発生しました。',
    'common.retry': '再試行',
    'common.back': '戻る',
    'common.close': '閉じる',
    'common.cancel': 'キャンセル',
    'common.questions': '問',
    'common.of': '/',
    'common.none': 'なし',
    'common.open': '開く',
    'nav.study': '学習',
    'nav.exams': '模試',
    'nav.progress': '進捗',
    'nav.settings': '設定',
    'section.vocabulary': '語彙',
    'section.grammar': '文法',
    'section.reading': '読解',
    'section.listening': '聴解',
    'home.title': '学習を選ぶ',
    'home.subtitle': '問題パターン別に練習、または時間制限付きの模試。',
    'home.answered': '解答済み',
    'home.review': '復習',
    'home.practice': '練習',
    'home.shuffle': 'ランダム練習',
    'home.allDone': 'このパターンの問題はすべて解答済みです。',
    'home.noQuestions': 'このパターンには問題がありません。',
    'home.contentNote': '2010–2024年の公式JLPT問題。個人学習用です。',
    'home.level': 'レベル',
    'drill.normal': '練習',
    'drill.review': '復習',
    'drill.shuffle': 'シャッフル',
    'drill.question': '問題',
    'drill.check': '解答を確認',
    'drill.next': '次へ',
    'drill.finish': '終了',
    'drill.correct': '正解！',
    'drill.incorrect': '不正解',
    'drill.correctAnswer': '正解',
    'drill.showTranscript': 'スクリプトを表示',
    'drill.hideTranscript': 'スクリプトを隠す',
    'drill.passage': '本文',
    'drill.bookmark': '保存',
    'drill.bookmarked': '保存済み',
    'drill.completed': '完了',
    'drill.completedNormal': 'このパターンの問題はすべて解答済みです。',
    'drill.completedMistakes': 'このパターンに間違えた問題はありません。',
    'drill.practiceMistakes': '間違えた問題を練習',
    'drill.backHome': '学習に戻る',
    'drill.noQuestions': 'このモードには問題がありません。',
    'drill.gated': '解答してからスクリプトを表示できます。',
    'drill.batch': 'セット',
    'drill.yourAnswer': 'あなたの解答',
    'drill.tapChoice': '選択肢を選んでから確認してください。',
    'listening.title': '聴解練習',
    'listening.selectExam': '試験回を選択',
    'listening.noListening': 'この回に聴解はありません。',
    'listening.noAudio': '音声がありません',
    'listening.chooseFile': '音声ファイルを選択',
    'listening.openDrive': 'Driveリンクを開く',
    'listening.audioSource': '音声ソース',
    'listening.fileSource': 'ローカルファイル',
    'listening.driveSource': 'Google Drive',
    'listening.detach': 'ファイルを削除',
    'listening.hint': '音声は同梱されていません。ローカルファイルを選ぶかDriveリンクを開いてください。問題ごとの再生位置はないため手動でシークしてください。',
    'listening.backExams': '模試一覧に戻る',
    'listening.audioMissing': 'イラスト問題の音声は利用できません。解答は参考用です。',
    'exams.title': '模試',
    'exams.subtitle': '試験回ごとに時間制限付きで挑戦。',
    'exams.sections': 'セクション',
    'exams.start': '開始',
    'exams.partial': '一部のみの練習 — 完全な試験ではありません',
    'exams.minutes': '分',
    'exams.submit': '提出',
    'exams.submitConfirm': '提出して終了しますか？未解答は不正解になります。',
    'exams.timeUp': '時間切れ',
    'exams.result': '結果',
    'exams.score': '得点',
    'exams.accuracy': '正答率',
    'exams.duration': '所要時間',
    'exams.bySection': 'セクション別',
    'exams.review': '解答を確認',
    'exams.retake': '再挑戦',
    'exams.backList': '模試一覧に戻る',
    'exams.noQuestions': '選択したセクションに問題がありません。',
    'exams.yourAnswer': 'あなたの解答',
    'exams.correctAnswer': '正解',
    'exams.unanswered': '未解答',
    'exams.flag': '復習用に印を付ける',
    'exams.flagged': '印付き',
    'exams.questionNav': '問題',
    'exams.countDown': '残り時間',
    'exams.note': '一部の回はラベルを付け、時間は目安です。',
    'progress.title': '進捗',
    'progress.answered': '解答済み',
    'progress.correct': '正解',
    'progress.accuracy': '正答率',
    'progress.bookmarked': '保存済み',
    'progress.mistakes': '間違い',
    'progress.overview': '概要',
    'progress.noMistakes': '現在間違えた問題はありません。よくできました！',
    'progress.noBookmarks': '保存した問題はまだありません。',
    'progress.practiceType': 'このパターンを練習',
    'progress.reviewType': '間違いを復習',
    'progress.clearBookmarks': '保存をすべて削除',
    'progress.totalQuestions': '総問題数',
    'settings.title': '設定',
    'settings.language': '言語',
    'settings.level': '現在のレベル',
    'settings.font': '文字サイズ',
    'settings.data': 'あなたのデータ',
    'settings.reset': 'ローカルデータをリセット',
    'settings.resetConfirm': '進捗・保存・音声ファイルをすべて削除しますか？',
    'settings.answered': '解答済みの問題',
    'settings.bookmarks': '保存した問題',
    'settings.mistakes': '現在の間違い',
    'settings.memoryOnly': '保存領域を利用できません。進捗はこのセッション内だけ保持されます。',
    'settings.sourceNote': '問題データ: JLPT Dojo データセット。音声と画像は同梱されていません。',
    'settings.about': '情報'
  };

  var DICTIONARIES = { vi: DICT_VI, en: DICT_EN, ja: DICT_JA };

  function getLang() {
    return getState().lang;
  }

  function t(key) {
    var lang = getLang();
    var dictionary = DICTIONARIES[lang];
    if (dictionary && hasOwn(dictionary, key)) {
      return dictionary[key];
    }
    if (hasOwn(DICT_EN, key)) {
      return DICT_EN[key];
    }
    if (hasOwn(DICT_VI, key)) {
      return DICT_VI[key];
    }
    return key;
  }

  function initLang() {
    document.documentElement.lang = getState().lang;
  }

  function setLang(lang) {
    if (!DICTIONARIES[lang]) {
      return;
    }
    patchState({ lang: lang });
    document.documentElement.lang = lang;
  }

  /* ---------- config & state ---------- */

  var STORAGE_KEY = 'jlpt-dojo:v1';

  function defaultState() {
    return {
      level: 'N3',
      lang: 'vi',
      fontScale: 1,
      history: {},
      bookmarks: [],
      audioSources: {},
      examSections: {}
    };
  }

  function loadState() {
    var loaded = defaultState();
    var raw = Legacy.storage.getItem(STORAGE_KEY);
    var parsed = null;

    if (raw) {
      try {
        parsed = parseJSON(raw);
      } catch (error) {
        parsed = null;
      }
    }

    if (parsed) {
      extend(loaded, parsed);
    }
    if (!loaded.history) {
      loaded.history = {};
    }
    if (!isArray(loaded.bookmarks)) {
      loaded.bookmarks = [];
    }
    if (!loaded.audioSources) {
      loaded.audioSources = {};
    }
    if (!loaded.examSections) {
      loaded.examSections = {};
    }
    if (contains(LEVELS, loaded.level) === false) {
      loaded.level = 'N3';
    }
    if (!DICTIONARIES[loaded.lang]) {
      loaded.lang = 'vi';
    }
    if (!loaded.fontScale) {
      loaded.fontScale = 1;
    }
    return loaded;
  }

  var state = loadState();

  function getState() {
    return state;
  }

  function persist() {
    var serialized;
    try {
      serialized = stringifyJSON(state);
      Legacy.storage.setItem(STORAGE_KEY, serialized);
    } catch (error) {
      /* In-memory storage is still updated by setItem. */
    }
  }

  function patchState(patch) {
    extend(state, patch);
    persist();
    return state;
  }

  function recordAnswer(questionId, correct) {
    var previous = state.history[questionId] || { n: 0 };
    state.history[questionId] = {
      c: correct ? 1 : 0,
      n: (previous.n || 0) + 1,
      t: Legacy.now()
    };
    persist();
  }

  function isBookmarked(questionId) {
    return contains(state.bookmarks, questionId);
  }

  function toggleBookmark(questionId) {
    var list = state.bookmarks.slice();
    var position = indexOf(list, questionId);
    if (position >= 0) {
      list.splice(position, 1);
    } else {
      list.push(questionId);
    }
    state.bookmarks = list;
    persist();
    return position < 0;
  }

  function clearBookmarks() {
    state.bookmarks = [];
    persist();
  }

  function getAudioSource(key) {
    return state.audioSources[key] || null;
  }

  function setAudioSource(key, source) {
    state.audioSources[key] = source;
    persist();
  }

  function clearAudioSource(key) {
    if (hasOwn(state.audioSources, key)) {
      delete state.audioSources[key];
      persist();
    }
  }

  function getExamSections(level) {
    return state.examSections[level] || null;
  }

  function setExamSections(level, sections) {
    state.examSections[level] = sections;
    persist();
  }

  function resetAll() {
    state = defaultState();
    persist();
  }

  /* ---------- hash router ---------- */

  function decodePart(part) {
    try {
      return decodeURIComponent(part);
    } catch (error) {
      return part;
    }
  }

  function parseQuery(search) {
    var map = {};
    var pairs;
    var i;
    var pair;
    var split;

    if (search) {
      pairs = String(search).split('&');
      for (i = 0; i < pairs.length; i += 1) {
        if (!pairs[i]) {
          continue;
        }
        split = pairs[i].split('=');
        map[decodePart(split[0])] = split.length > 1 ? decodePart(split.slice(1).join('=')) : '';
      }
    }

    return {
      map: map,
      get: function (key) {
        return hasOwn(map, key) ? map[key] : null;
      }
    };
  }

  function parseRoute(hash) {
    var raw = String(hash || window.location.hash || '').replace(/^#/, '');
    var question = raw.indexOf('?');
    var path = question >= 0 ? raw.slice(0, question) : raw;
    var search = question >= 0 ? raw.slice(question + 1) : '';
    var rawParts = path.split('/');
    var parts = [];
    var i;
    var name;
    var query = parseQuery(search);

    for (i = 0; i < rawParts.length; i += 1) {
      if (rawParts[i]) {
        parts.push(decodePart(rawParts[i]));
      }
    }

    name = parts[0];

    if (!name) {
      return { name: 'home', query: query };
    }
    if (name === 'drill') {
      return { name: 'drill', level: parts[1], mondaiId: parts[2], query: query };
    }
    if (name === 'listening') {
      return { name: 'listening', level: parts[1], examId: parts[2], query: query };
    }
    if (name === 'exams') {
      return { name: 'exams', level: parts[1], query: query };
    }
    if (name === 'exam') {
      return { name: 'exam', level: parts[1], examId: parts[2], query: query };
    }
    if (name === 'progress') {
      return { name: 'progress', query: query };
    }
    if (name === 'settings') {
      return { name: 'settings', query: query };
    }
    return { name: 'notfound', query: query };
  }

  function go(path) {
    var target = String(path || '/');
    var next;
    if (target.charAt(0) !== '/') {
      target = '/' + target;
    }
    next = '#' + target;
    if (window.location.hash === next) {
      render();
      return;
    }
    window.location.hash = next;
  }

  function routePath(route) {
    var mode;
    if (route.name === 'drill') {
      mode = route.query.get('mode');
      return '/drill/' + encodeURIComponent(route.level || '') + '/' +
        encodeURIComponent(route.mondaiId || '') + (mode ? '?mode=' + encodeURIComponent(mode) : '');
    }
    if (route.name === 'listening') {
      return '/listening/' + encodeURIComponent(route.level || '') +
        (route.examId ? '/' + encodeURIComponent(route.examId) : '');
    }
    if (route.name === 'exams') {
      return '/exams/' + encodeURIComponent(route.level || '');
    }
    if (route.name === 'exam') {
      return '/exam/' + encodeURIComponent(route.level || '') + '/' +
        encodeURIComponent(route.examId || '');
    }
    if (route.name === 'progress') {
      return '/progress';
    }
    if (route.name === 'settings') {
      return '/settings';
    }
    return '/';
  }

  /* ---------- data urls, loader & catalog ---------- */

  function metadataUrl(name) {
    return DATA + 'metadata/' + name;
  }

  function mondaiUrl(level, info) {
    return DATA + level + '/by_mondai/' + info.relative_path;
  }

  function examUrl(level, examId) {
    var text = String(examId);
    return DATA + level + '/by_exam/' + text.slice(0, 4) + '_' + text.slice(4) + '.json';
  }

  var jsonCache = {};

  function loadCached(url, callback) {
    var entry = jsonCache[url];
    var i;
    var list;

    if (entry) {
      if (entry.data !== null && entry.data !== undefined) {
        callback(null, entry.data);
        return;
      }
      if (entry.error) {
        delete jsonCache[url];
      } else {
        entry.callbacks.push(callback);
        return;
      }
    }

    entry = { data: null, error: null, callbacks: [callback] };
    jsonCache[url] = entry;

    Legacy.loadJSON(url, function (error, data) {
      var pending = entry.callbacks;
      entry.callbacks = [];
      if (error) {
        entry.error = error;
        delete jsonCache[url];
        for (i = 0; i < pending.length; i += 1) {
          pending[i](error, null);
        }
        return;
      }
      entry.data = data;
      list = pending;
      for (i = 0; i < list.length; i += 1) {
        list[i](null, data);
      }
    });
  }

  function loadMany(urls, callback) {
    var results = [];
    var remaining = urls.length;
    var firstError = null;
    var index;

    if (!remaining) {
      callback(null, results);
      return;
    }

    function doneAt(position, error, data) {
      if (error && !firstError) {
        firstError = error;
      }
      results[position] = data;
      remaining -= 1;
      if (remaining === 0) {
        callback(firstError, results);
      }
    }

    for (index = 0; index < urls.length; index += 1) {
      (function (position) {
        loadCached(urls[position], function (error, data) {
          doneAt(position, error, data);
        });
      }(index));
    }
  }

  function passageContext(passage) {
    passage = passage || {};
    return {
      id: passage.id || '',
      text_html: passage.text_html || '',
      text_plain: passage.text_plain || '',
      images: passage.images || []
    };
  }

  function singleGroup(question) {
    return { id: question.id, kind: 'single', passage: null, questions: [question] };
  }

  function questionOrder(a, b) {
    var left = Number(a.order);
    var right = Number(b.order);
    if (isNaN(left)) {
      left = 0;
    }
    if (isNaN(right)) {
      right = 0;
    }
    return left - right;
  }

  function sortGroupQuestions(group) {
    if (group && group.questions && group.questions.length > 1) {
      group.questions.sort(questionOrder);
    }
    return group;
  }

  function normalizePassageText(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/\s+/g, ' ')
      .replace(/^ /, '')
      .replace(/ $/, '');
  }

  function passageGroupKey(question) {
    var passage = question && question.passage ? question.passage : {};
    var passageId = passage.id ? String(passage.id) : '';
    var text = normalizePassageText(passage.text_html);
    var context;

    if (passageId) {
      return 'id:' + passageId;
    }

    if (!text) {
      text = normalizePassageText(passage.text_plain);
      if (text) {
        text = 'plain:' + text;
      }
    } else {
      text = 'html:' + text;
    }

    if (!text) {
      return '';
    }

    /* Text keys are scoped to their exam and Mondai so identical wording in
       unrelated sessions cannot be merged into one passage. */
    context = String(question.exam_id || '') + ':' + String(question.mondai_id || '');
    return context + ':' + text;
  }

  function groupQuestionsByPassage(sourceQuestions) {
    var groups = [];
    var groupsByKey = {};
    var questions = isArray(sourceQuestions) ? sourceQuestions : [];
    var i;
    var question;
    var context;
    var key;
    var group;
    var copy;

    for (i = 0; i < questions.length; i += 1) {
      question = questions[i];
      key = passageGroupKey(question);

      if (!key) {
        groups.push(singleGroup(question));
        continue;
      }

      if (hasOwn(groupsByKey, key)) {
        group = groupsByKey[key];
        copy = clone(question);
        copy.passage = group.passage;
        group.questions.push(copy);
        continue;
      }

      context = passageContext(question.passage);
      copy = clone(question);
      copy.passage = context;
      group = {
        id: context.id || ('passage_' + question.id),
        kind: 'passage',
        passage: context,
        questions: [copy]
      };
      groupsByKey[key] = group;
      groups.push(group);
    }

    for (i = 0; i < groups.length; i += 1) {
      sortGroupQuestions(groups[i]);
    }

    return groups;
  }

  function flattenPassageQuestions(passages) {
    var questions = [];
    var context;
    var sourceQuestions;
    var i;
    var j;
    var copy;

    for (i = 0; i < passages.length; i += 1) {
      context = passageContext(passages[i]);
      sourceQuestions = passages[i].questions || [];
      for (j = 0; j < sourceQuestions.length; j += 1) {
        copy = clone(sourceQuestions[j]);
        copy.passage = context;
        questions.push(copy);
      }
    }

    return questions;
  }

  /* Optimized exam files store passages once at the top level and questions
     reference them with passage_id. Legacy exam files keep the passage object
     embedded in every question, so both shapes are accepted here. */
  function examPassageIndex(data) {
    var index = {};
    var passages = data ? data.passages : null;
    var keys;
    var passage;
    var key;
    var i;

    if (isArray(passages)) {
      for (i = 0; i < passages.length; i += 1) {
        passage = passages[i];
        if (passage && passage.id !== null && passage.id !== undefined) {
          index[String(passage.id)] = passageContext(passage);
        }
      }
    } else if (passages && typeof passages === 'object') {
      keys = objectKeys(passages);
      for (i = 0; i < keys.length; i += 1) {
        key = keys[i];
        passage = passages[key];
        if (passage) {
          index[passage.id !== null && passage.id !== undefined ? String(passage.id) : key] =
            passageContext(passage);
        }
      }
    }

    return index;
  }

  function resolveExamQuestions(data) {
    var index = examPassageIndex(data);
    var sourceQuestions = data && isArray(data.questions) ? data.questions : [];
    var questions = [];
    var question;
    var passageId;
    var copy;
    var i;

    for (i = 0; i < sourceQuestions.length; i += 1) {
      question = sourceQuestions[i];
      copy = clone(question);
      passageId = question.passage_id;

      if (passageId !== null && passageId !== undefined &&
          hasOwn(index, String(passageId))) {
        copy.passage = index[String(passageId)];
      } else if (question.passage) {
        copy.passage = passageContext(question.passage);
      }

      delete copy.passage_id;
      questions.push(copy);
    }

    return questions;
  }

  function loadMondai(level, info, callback) {
    loadCached(mondaiUrl(level, info), function (error, data) {
      var groups = [];
      var questions;
      var i;
      if (error) {
        callback(error, null);
        return;
      }
      if (data && isArray(data.passages) && data.passages.length) {
        groups = groupQuestionsByPassage(flattenPassageQuestions(data.passages));
      }
      if (!groups.length && data && isArray(data.questions)) {
        groups = groupQuestionsByPassage(data.questions);
      }
      questions = [];
      for (i = 0; i < groups.length; i += 1) {
        questions = questions.concat(groups[i].questions);
      }
      callback(null, { level: level, info: info, questions: questions, groups: groups });
    });
  }

  function loadMondaiSet(level, infos, callback) {
    var results = [];
    var remaining = infos.length;
    var firstError = null;

    if (!remaining) {
      callback(null, []);
      return;
    }

    for (var i = 0; i < infos.length; i += 1) {
      (function (position) {
        loadMondai(level, infos[position], function (error, set) {
          if (error && !firstError) {
            firstError = error;
          }
          results[position] = set;
          remaining -= 1;
          if (remaining === 0) {
            callback(firstError, results);
          }
        });
      }(i));
    }
  }

  function loadExam(level, examId, callback) {
    loadCached(examUrl(level, examId), function (error, data) {
      var groups;
      var questions = [];
      var sourceQuestions;
      var i;

      if (error) {
        callback(error, null);
        return;
      }

      sourceQuestions = resolveExamQuestions(data);
      groups = groupQuestionsByPassage(sourceQuestions);

      for (i = 0; i < groups.length; i += 1) {
        questions = questions.concat(groups[i].questions);
      }

      callback(null, {
        level: level,
        examId: examId,
        data: data,
        questions: questions,
        groups: groups
      });
    });
  }

  var indexCache = null;
  var catalogCache = null;

  function getMondaiIndex(callback) {
    if (indexCache) {
      callback(null, indexCache);
      return;
    }
    loadCached(DATA + 'mondai_index.json', function (error, data) {
      if (error) {
        callback(error, null);
        return;
      }
      indexCache = data;
      callback(null, data);
    });
  }

  function getCatalog(callback) {
    if (catalogCache) {
      callback(null, catalogCache);
      return;
    }

    loadMany([
      metadataUrl('mondai_catalog_n1.json'),
      metadataUrl('mondai_catalog_n2.json'),
      metadataUrl('mondai_catalog_n3.json'),
      metadataUrl('exam_availability_matrix.json')
    ], function (error, data) {
      var levels = {};
      var definitions;
      var i;
      var mondais;
      var sessions;
      var key;
      var info;
      var sessionSource;
      var session;
      var level;

      if (error) {
        callback(error, null);
        return;
      }

      definitions = [['N1', data[0]], ['N2', data[1]], ['N3', data[2]]];
      for (i = 0; i < definitions.length; i += 1) {
        level = definitions[i][0];
        mondais = [];
        for (key in definitions[i][1]) {
          if (hasOwn(definitions[i][1], key)) {
            info = clone(definitions[i][1][key]);
            info.level = level;
            mondais.push(info);
          }
        }
        mondais.sort(function (a, b) {
          var sectionOrder = indexOf(SECTIONS, a.section) - indexOf(SECTIONS, b.section);
          if (sectionOrder !== 0) {
            return sectionOrder;
          }
          return (a.mondai_num || 0) - (b.mondai_num || 0);
        });

        sessions = [];
        sessionSource = data[3] && data[3].levels && data[3].levels[level] ?
          data[3].levels[level].sessions : {};
        for (key in sessionSource) {
          if (hasOwn(sessionSource, key)) {
            session = clone(sessionSource[key]);
            session.level = level;
            sessions.push(session);
          }
        }
        sessions.sort(function (a, b) {
          if ((b.year || 0) !== (a.year || 0)) {
            return (b.year || 0) - (a.year || 0);
          }
          return (b.month || 0) - (a.month || 0);
        });

        levels[level] = { mondais: mondais, sessions: sessions };
      }

      catalogCache = levels;
      callback(null, levels);
    });
  }

  function findMondai(levels, level, mondaiId) {
    var list = levels[level] ? levels[level].mondais : [];
    var i;
    for (i = 0; i < list.length; i += 1) {
      if (list[i].mondai_id === mondaiId) {
        return list[i];
      }
    }
    return null;
  }

  function findSession(levels, level, examId) {
    var list = levels[level] ? levels[level].sessions : [];
    var i;
    for (i = 0; i < list.length; i += 1) {
      if (list[i].exam_id === examId) {
        return list[i];
      }
    }
    return null;
  }

  function isValidLevel(levels, level) {
    return contains(LEVELS, level) && !!levels[level];
  }

  function computeMondaiStats(index) {
    var result = {};
    var levelIndex;
    var level;
    var mondaiId;
    var ids;
    var entry;
    var answered;
    var correct;
    var mistakes;
    var i;
    var j;

    for (i = 0; i < LEVELS.length; i += 1) {
      level = LEVELS[i];
      result[level] = {};
      levelIndex = index[level] || {};
      for (mondaiId in levelIndex) {
        if (!hasOwn(levelIndex, mondaiId)) {
          continue;
        }
        ids = levelIndex[mondaiId];
        answered = 0;
        correct = 0;
        mistakes = 0;
        for (j = 0; j < ids.length; j += 1) {
          entry = state.history[ids[j]];
          if (!entry) {
            continue;
          }
          answered += 1;
          if (entry.c === 1) {
            correct += 1;
          } else {
            mistakes += 1;
          }
        }
        result[level][mondaiId] = {
          answered: answered,
          correct: correct,
          mistakes: mistakes,
          total: ids.length
        };
      }
    }
    return result;
  }

  function mondaiStats(callback) {
    getMondaiIndex(function (error, index) {
      if (error) {
        callback(error, null);
        return;
      }
      callback(null, computeMondaiStats(index));
    });
  }

  /* ---------- domain helpers ---------- */

  var SECTION_MINUTES = {
    N1: { vocabulary: 18, grammar: 22, reading: 70, listening: 60 },
    N2: { vocabulary: 15, grammar: 20, reading: 70, listening: 50 },
    N3: { vocabulary: 15, grammar: 18, reading: 40, listening: 40 }
  };

  function sectionOf(question) {
    var prefix = String(question.mondai_id || '').split('_')[0];
    if (prefix === 'vocab') {
      return 'vocabulary';
    }
    if (prefix === 'grammar' || prefix === 'reading' || prefix === 'listening') {
      return prefix;
    }
    return 'other';
  }

  function groupBySection(questions) {
    var groups = { vocabulary: [], grammar: [], reading: [], listening: [] };
    var i;
    var section;
    for (i = 0; i < questions.length; i += 1) {
      section = sectionOf(questions[i]);
      if (!groups[section]) {
        groups[section] = [];
      }
      groups[section].push(questions[i]);
    }
    return groups;
  }

  function examMinutes(level, sections) {
    var table = SECTION_MINUTES[level] || SECTION_MINUTES.N3;
    var total = 0;
    var i;
    for (i = 0; i < sections.length; i += 1) {
      total += table[sections[i]] || 0;
    }
    return total;
  }

  function scoreExam(questions, answers) {
    var correct = 0;
    var points = 0;
    var maxPoints = 0;
    var i;
    var question;
    for (i = 0; i < questions.length; i += 1) {
      question = questions[i];
      maxPoints += question.points || 1;
      if (answers[question.id] === question.correct_answer) {
        correct += 1;
        points += question.points || 1;
      }
    }
    return {
      correct: correct,
      total: questions.length,
      points: points,
      maxPoints: maxPoints,
      accuracy: questions.length ? Math.round((correct / questions.length) * 100) : 0
    };
  }

  function formatDuration(milliseconds) {
    var total = Math.max(0, Math.floor(milliseconds / 1000));
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var seconds = total % 60;
    if (hours) {
      return hours + ':' + pad2(minutes) + ':' + pad2(seconds);
    }
    return pad2(minutes) + ':' + pad2(seconds);
  }

  function shuffle(list) {
    var out = list.slice();
    var i;
    var j;
    var temporary;
    for (i = out.length - 1; i > 0; i -= 1) {
      j = Math.floor(Math.random() * (i + 1));
      temporary = out[i];
      out[i] = out[j];
      out[j] = temporary;
    }
    return out;
  }

  function isMistake(questionId) {
    var entry = state.history[questionId];
    return !!(entry && entry.c === 0);
  }

  function isAnswered(questionId) {
    return !!state.history[questionId];
  }

  function unitAnswered(unit) {
    var i;
    for (i = 0; i < unit.questions.length; i += 1) {
      if (!isAnswered(unit.questions[i].id)) {
        return false;
      }
    }
    return true;
  }

  function unitHasMistake(unit) {
    var i;
    for (i = 0; i < unit.questions.length; i += 1) {
      if (isMistake(unit.questions[i].id)) {
        return true;
      }
    }
    return false;
  }

  function pickUnits(groups, mode, limit, seen) {
    var pool = [];
    var i;
    var group;
    var shuffled;

    for (i = 0; i < groups.length; i += 1) {
      group = groups[i];
      if (seen[group.id]) {
        continue;
      }
      if (mode === 'mistakes') {
        if (!unitHasMistake(group)) {
          continue;
        }
      } else if (mode !== 'shuffle') {
        if (unitAnswered(group)) {
          continue;
        }
      }
      pool.push(group);
    }

    shuffled = shuffle(pool);
    if (shuffled.length > limit) {
      shuffled.length = limit;
    }
    return shuffled;
  }

  /* ---------- DOM components ---------- */

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    var key;
    var value;
    var list;
    var child;
    var i;

    if (isArray(attrs)) {
      children = attrs;
      attrs = {};
    }
    if (!attrs) {
      attrs = {};
    }

    for (key in attrs) {
      if (!hasOwn(attrs, key)) {
        continue;
      }
      value = attrs[key];
      if (value === null || value === undefined || value === false) {
        continue;
      }

      if (key === 'class') {
        node.className = String(value);
      } else if (key === 'text') {
        setText(node, value);
      } else if (key === 'on') {
        for (var eventName in value) {
          if (hasOwn(value, eventName)) {
            bindEvent(node, eventName, value[eventName]);
          }
        }
      } else if (/^on[A-Z]/.test(key)) {
        bindEvent(node, key.slice(2).toLowerCase(), value);
      } else if (key === 'value') {
        node.value = String(value);
        node.setAttribute('value', String(value));
      } else if (key === 'disabled' || key === 'checked' || key === 'selected') {
        node[key] = !!value;
        if (value) {
          node.setAttribute(key, key);
        } else {
          node.removeAttribute(key);
        }
      } else {
        try {
          node.setAttribute(key, String(value));
        } catch (attributeError) {
          /* Ignore attributes the legacy element does not understand. */
        }
      }
    }

    if (children === null || children === undefined) {
      children = [];
    } else if (!isArray(children)) {
      children = [children];
    }

    list = children;
    for (i = 0; i < list.length; i += 1) {
      child = list[i];
      if (child === null || child === undefined || child === false) {
        continue;
      }
      if (child.nodeType) {
        node.appendChild(child);
      } else {
        node.appendChild(document.createTextNode(String(child)));
      }
    }

    return node;
  }

  function button(label, onClick, className) {
    return el('button', {
      type: 'button',
      'class': className || 'btn',
      text: label,
      onClick: onClick
    });
  }

  function card(className, children) {
    return el('section', { 'class': trim('card ' + (className || '')) }, children);
  }

  function header(title, subtitle) {
    return el('header', { 'class': 'page-header' }, [
      el('h1', { text: title }),
      subtitle ? el('p', { 'class': 'muted', text: subtitle }) : null
    ]);
  }

  function pill(text, className) {
    return el('span', { 'class': trim('pill ' + (className || '')), text: text });
  }

  function progressBar(ratio) {
    var wrap = el('div', { 'class': 'progress', role: 'progressbar' });
    var fill = el('div', { 'class': 'progress-fill' });
    var percent = Math.min(100, Math.max(0, ratio * 100));
    fill.style.width = percent + '%';
    wrap.appendChild(fill);
    return wrap;
  }

  function emptyState(message) {
    return el('div', { 'class': 'empty-state', text: message });
  }

  function loadingView() {
    return el('div', { 'class': 'state-view', text: t('common.loading') });
  }

  function errorView(error, onRetry) {
    var retry = onRetry ? button(t('common.retry'), onRetry, 'btn btn-small') : null;
    var message = error && error.message ? error.message : String(error || '');
    return el('div', { 'class': 'state-view error-view' }, [
      el('p', { text: t('common.error') }),
      el('small', { 'class': 'muted', text: message }),
      retry
    ]);
  }

  var toastTimer = null;

  function toast(message) {
    var host = document.getElementById('toast');
    if (!host) {
      return;
    }
    setText(host, message);
    addClass(host, 'visible');
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(function () {
      removeClass(host, 'visible');
    }, 2200);
  }

  function confirmAction(message) {
    return window.confirm(message);
  }

  /* ---------- rich text rendering & sanitising ---------- */

  var ALLOWED_TAGS = {
    U: 1, B: 1, STRONG: 1, I: 1, EM: 1, BR: 1, P: 1, SPAN: 1,
    OL: 1, UL: 1, LI: 1, DIV: 1, CENTER: 1, TABLE: 1, THEAD: 1,
    TBODY: 1, TFOOT: 1, TR: 1, TD: 1, TH: 1, CAPTION: 1,
    H3: 1, H4: 1, H5: 1, A: 1, SUP: 1, SUB: 1, SMALL: 1,
    HR: 1, INS: 1, DEL: 1, BLOCKQUOTE: 1
  };

  var BLOCKED_TAGS = {
    SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1,
    FORM: 1, INPUT: 1, LABEL: 1, SELECT: 1, OPTION: 1,
    TEXTAREA: 1, BUTTON: 1, IMG: 1, SVG: 1, MATH: 1, LINK: 1,
    META: 1, BASE: 1, NOSCRIPT: 1, TEMPLATE: 1, VIDEO: 1, AUDIO: 1
  };

  var ALLOWED_STYLES = {
    'text-align': 1,
    'vertical-align': 1,
    'width': 1,
    'height': 1,
    'border': 1,
    'border-collapse': 1,
    'border-spacing': 1,
    'padding': 1,
    'margin': 1,
    'font-weight': 1,
    'font-style': 1,
    'text-decoration': 1,
    'white-space': 1,
    'color': 1,
    'background-color': 1,
    'line-height': 1,
    'font-size': 1
  };

  function safeUrl(value) {
    var url = trim(value);
    if (!url) {
      return null;
    }
    if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) {
      return url;
    }
    if (/^\.{0,2}\//.test(url)) {
      return url;
    }
    return null;
  }

  function sanitizeStyle(value) {
    var parts = String(value || '').split(';');
    var output = [];
    var i;
    var split;
    var property;
    var styleValue;

    for (i = 0; i < parts.length; i += 1) {
      split = parts[i].indexOf(':');
      if (split < 0) {
        continue;
      }
      property = trim(parts[i].slice(0, split)).toLowerCase();
      styleValue = trim(parts[i].slice(split + 1));
      if (!ALLOWED_STYLES[property] || !styleValue) {
        continue;
      }
      if (/expression\s*\(|javascript:|url\s*\(/i.test(styleValue)) {
        continue;
      }
      output.push(property + ':' + styleValue);
    }
    return output.join(';');
  }

  function copySafeAttributes(source, target, tagName) {
    var style = source.getAttribute('style');
    var colspan;
    var rowspan;
    var href;
    var title;
    var width;

    if (style) {
      var safeStyle = sanitizeStyle(style);
      if (safeStyle) {
        target.setAttribute('style', safeStyle);
      }
    }

    if (tagName === 'TD' || tagName === 'TH') {
      colspan = source.getAttribute('colspan');
      rowspan = source.getAttribute('rowspan');
      if (colspan && /^\d+$/.test(colspan)) {
        target.setAttribute('colspan', colspan);
      }
      if (rowspan && /^\d+$/.test(rowspan)) {
        target.setAttribute('rowspan', rowspan);
      }
    }

    if (tagName === 'TABLE' || tagName === 'TD' || tagName === 'TH' || tagName === 'DIV') {
      width = source.getAttribute('width');
      if (width && /^[\d%]+$/.test(width)) {
        target.setAttribute('width', width);
      }
    }

    if (tagName === 'A') {
      href = safeUrl(source.getAttribute('href'));
      if (href) {
        target.setAttribute('href', href);
        target.setAttribute('target', '_blank');
        target.setAttribute('rel', 'noopener');
      }
      title = source.getAttribute('title');
      if (title) {
        target.setAttribute('title', title);
      }
    }
  }

  function copyRichNode(source, target) {
    var tagName;
    var tag;
    var safeNode;
    var children;
    var i;

    if (source.nodeType === 3) {
      target.appendChild(document.createTextNode(source.nodeValue || ''));
      return;
    }
    if (source.nodeType !== 1) {
      return;
    }

    tagName = source.tagName ? source.tagName.toUpperCase() : '';

    if (BLOCKED_TAGS[tagName]) {
      return;
    }

    /* Drop scraped answer keys and duplicated question blocks. */
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(String(source.getAttribute('style') || ''))) {
      return;
    }
    if (/\b(question_list|answer_1row|answers|diemso\w*)\b/i.test(String(source.className || ''))) {
      return;
    }
    if (/^diemso/i.test(String(source.id || ''))) {
      return;
    }

    if (!ALLOWED_TAGS[tagName]) {
      children = source.childNodes;
      for (i = 0; i < children.length; i += 1) {
        copyRichNode(children[i], target);
      }
      return;
    }

    tag = tagName.toLowerCase();
    safeNode = document.createElement(tag);
    copySafeAttributes(source, safeNode, tagName);

    children = source.childNodes;
    for (i = 0; i < children.length; i += 1) {
      copyRichNode(children[i], safeNode);
    }
    target.appendChild(safeNode);
  }

  function renderRichText(target, html) {
    var holder;
    var children;
    var i;

    clearChildren(target);
    holder = document.createElement('div');
    holder.innerHTML = html || '';
    children = holder.childNodes;

    for (i = 0; i < children.length; i += 1) {
      copyRichNode(children[i], target);
    }
    return target;
  }

  function createRichText(html, className) {
    var node = document.createElement('div');
    if (className) {
      node.className = className;
    }
    return renderRichText(node, html);
  }


  /* ---------- home view ---------- */

  function homeLevelButton(targetLevel, activeLevel) {
    return button(targetLevel, function () {
      patchState({ level: targetLevel });
      render();
    }, 'btn btn-small ' + (targetLevel === activeLevel ? 'btn-primary' : 'btn-outline'));
  }

  function renderHome(route, levels, done) {
    var st = getState();
    var level = st.level;
    var levelEntry = levels[level];

    mondaiStats(function (error, stats) {
      var root;
      var levelBar;
      var i;
      var j;
      var section;
      var list;
      var info;
      var s;
      var ratio;
      var isListening;
      var practiceTarget;
      var reviewButton;
      var cardActions;

      if (error) {
        done(error, null);
        return;
      }
      if (!levelEntry) {
        done(null, el('div', { 'class': 'state-view', text: t('common.error') }));
        return;
      }

      root = el('div', { 'class': 'page' });
      root.appendChild(header(t('home.title'), t('home.subtitle')));

      levelBar = el('div', { 'class': 'level-picker' });
      for (i = 0; i < LEVELS.length; i += 1) {
        levelBar.appendChild(homeLevelButton(LEVELS[i], level));
      }
      root.appendChild(levelBar);

      root.appendChild(el('div', { 'class': 'toolbar' }, [
        button(t('home.shuffle'), function () {
          go('/drill/' + level + '/all?mode=shuffle');
        }, 'btn btn-primary')
      ]));

      for (i = 0; i < SECTIONS.length; i += 1) {
        section = SECTIONS[i];
        list = [];
        for (j = 0; j < levelEntry.mondais.length; j += 1) {
          if (levelEntry.mondais[j].section === section) {
            list.push(levelEntry.mondais[j]);
          }
        }
        if (!list.length) {
          continue;
        }

        root.appendChild(el('h2', { 'class': 'section-heading' }, [
          t('section.' + section),
          el('span', { 'class': 'muted small', text: ' ' + list.length })
        ]));

        for (j = 0; j < list.length; j += 1) {
          info = list[j];
          s = stats[level][info.mondai_id] || { answered: 0, total: 0, mistakes: 0, correct: 0 };
          ratio = s.total ? s.answered / s.total : 0;
          isListening = info.section === 'listening';
          practiceTarget = isListening ?
            '/listening/' + level + '?mondai=' + encodeURIComponent(info.mondai_id) :
            '/drill/' + level + '/' + encodeURIComponent(info.mondai_id);

          reviewButton = (!isListening && s.mistakes) ?
            button(t('home.review') + ' ' + s.mistakes, (function (target, count) {
              return function () {
                go('/drill/' + level + '/' + encodeURIComponent(target) + '?mode=mistakes');
              };
            }(info.mondai_id, s.mistakes)), 'btn btn-small btn-outline') : null;

          cardActions = el('div', { 'class': 'card-actions' }, [
            button(isListening ? t('listening.fullTest') : t('home.practice'), (function (target) {
              return function () {
                go(target);
              };
            }(practiceTarget)), 'btn btn-primary btn-small'),
            reviewButton
          ]);

          root.appendChild(card('mondai-card', [
            el('div', { 'class': 'mondai-head' }, [
              el('span', { 'class': 'mondai-num', text: circled(info.mondai_num) }),
              el('strong', { text: info.name_jp }),
              el('span', { 'class': 'spacer' }),
              pill(s.answered + '/' + s.total, s.total > 0 && s.answered === s.total ? 'done' : '')
            ]),
            el('p', { 'class': 'muted small desc', text: info.name_vi }),
            progressBar(ratio),
            cardActions
          ]));
        }
      }

      root.appendChild(el('p', {
        'class': 'footnote muted small',
        text: t('home.contentNote')
      }));

      done(null, root);
    });
  }

  /* ---------- exam catalog view ---------- */

  function renderExams(route, levels, done) {
    var level = route.level || getState().level;
    var root = el('div', { 'class': 'page' });
    var levelEntry = levels[level];
    var i;
    var j;
    var session;
    var keys;
    var counts;
    var section;
    var count;
    var sessionSections;

    root.appendChild(header(t('exams.title'), t('exams.subtitle')));

    if (!levelEntry) {
      root.appendChild(el('div', { 'class': 'state-view', text: t('common.error') }));
      done(null, root);
      return;
    }

    counts = '';

    for (i = 0; i < levelEntry.sessions.length; i += 1) {
      session = levelEntry.sessions[i];
      sessionSections = session.sections || {};
      keys = objectKeys(sessionSections);
      counts = [];
      for (j = 0; j < keys.length; j += 1) {
        section = keys[j];
        count = sessionSections[section];
        if (count > 0) {
          counts.push(t('section.' + section) + ' ' + count);
        }
      }

      root.appendChild(card('exam-row', [
        el('div', { 'class': 'exam-row-main' }, [
          el('div', { 'class': 'row wrap' }, [
            el('strong', { text: sessionLabel(session) }),
            session.partial ? pill(t('exams.partial'), 'warn') : null,
            session.has_listening ? null : pill(t('listening.noListening'), 'muted-pill')
          ]),
          el('p', {
            'class': 'muted small',
            text: session.total_questions + ' ' + t('common.questions') + ' · ' + counts.join(' · ')
          })
        ]),
        button(t('exams.start'), (function (examId) {
          return function () {
            go('/exam/' + level + '/' + examId);
          };
        }(session.exam_id)), 'btn btn-small btn-primary')
      ]));
    }

    root.appendChild(el('p', { 'class': 'footnote muted small', text: t('exams.note') }));
    done(null, root);
  }

  /* ---------- drill view ---------- */

  function paintOptions(labels, options, picked, reveal, correctId) {
    var i;
    for (i = 0; i < labels.length; i += 1) {
      removeClass(labels[i], 'selected');
      removeClass(labels[i], 'is-correct');
      removeClass(labels[i], 'is-wrong');
      if (reveal) {
        if (options[i].id === correctId) {
          addClass(labels[i], 'is-correct');
        }
        if (options[i].id === picked && picked !== correctId) {
          addClass(labels[i], 'is-wrong');
        }
        if (options[i].id === picked) {
          addClass(labels[i], 'selected');
        }
      } else if (picked !== undefined && options[i].id === picked) {
        addClass(labels[i], 'selected');
      }
    }
  }

  function disableOptions(labels) {
    var i;
    var inputs;
    for (i = 0; i < labels.length; i += 1) {
      inputs = labels[i].getElementsByTagName('input');
      if (inputs.length) {
        inputs[0].disabled = true;
      }
    }
  }

  function questionSession(question) {
    var examId = String(question.exam_id || '');
    return {
      year: Number(examId.slice(0, 4)),
      month: Number(examId.slice(4))
    };
  }

  function buildOptionLabels(question, answers, onAnswer) {
    var labels = [];
    var options = question.options || [];
    var i;

    for (i = 0; i < options.length; i += 1) {
      (function (option, position) {
        var input = el('input', {
          type: 'radio',
          name: 'question_' + question.id,
          value: String(option.id),
          checked: answers[question.id] === option.id
        });
        var label = el('label', { 'class': 'option' }, [
          input,
          el('span', { 'class': 'option-mark', text: optionMark(option.id || position + 1) }),
          el('span', { 'class': 'option-text', text: optionText(option, '—') })
        ]);
        var handler = function () {
          if (onAnswer) {
            onAnswer(option, labels);
          }
        };
        bindEvent(input, 'change', handler);
        bindEvent(input, 'click', handler);
        labels.push(label);
      }(options[i], i));
    }

    return labels;
  }

  function renderDrill(route, levels, done) {
    var level = route.level;
    var mondaiId = route.mondaiId;
    var mode = route.query.get('mode');
    var entry = levels[level];
    var root;

    if (mode !== 'mistakes' && mode !== 'shuffle') {
      mode = 'normal';
    }

    root = el('div', { 'class': 'page drill-page' });

    if (!entry) {
      root.appendChild(el('div', { 'class': 'state-view', text: t('common.error') }));
      done(null, root);
      return;
    }

    function setup(units, questions, title) {
      var counter = el('span', { 'class': 'pill' });
      var body = el('div', { 'class': 'drill-body' });
      var batch = [];
      var index = 0;
      var answers = {};
      var checked = false;
      var seen = {};
      var modeLabel = t(mode === 'mistakes' ? 'drill.review' : (mode === 'shuffle' ? 'drill.shuffle' : 'drill.normal'));
      var checkButton;
      var nextButton;

      root.appendChild(el('header', { 'class': 'drill-header' }, [
        button('‹', function () {
          go('/');
        }, 'icon-btn'),
        el('div', { 'class': 'drill-heading' }, [
          el('h1', { text: title }),
          el('p', { 'class': 'muted small', text: modeLabel })
        ]),
        counter
      ]));
      root.appendChild(body);

      function nextBatch() {
        batch = pickUnits(units, mode, 5, seen);
        for (var i = 0; i < batch.length; i += 1) {
          seen[batch[i].id] = true;
        }
        index = 0;
      }

      function advance() {
        index += 1;
        if (index >= batch.length) {
          nextBatch();
        }
        renderStep();
      }

      function renderComplete() {
        var hasMistakes = false;
        var i;
        setText(counter, t('drill.completed'));
        for (i = 0; i < questions.length; i += 1) {
          if (isMistake(questions[i].id)) {
            hasMistakes = true;
            break;
          }
        }

        clearChildren(body);
        body.appendChild(card('complete-card', [
          el('h2', { text: t('drill.completed') }),
          el('p', {
            'class': 'muted',
            text: mode === 'mistakes' ? t('drill.completedMistakes') : t('drill.completedNormal')
          }),
          el('div', { 'class': 'card-actions wrap' }, [
            mode !== 'mistakes' && mondaiId !== 'all' && hasMistakes ?
              button(t('drill.practiceMistakes'), function () {
                go('/drill/' + level + '/' + encodeURIComponent(mondaiId) + '?mode=mistakes');
              }, 'btn btn-outline') : null,
            button(t('drill.backHome'), function () {
              go('/');
            }, 'btn btn-primary')
          ])
        ]));
      }

      function renderStep() {
        var unit;
        var isPassage;
        var first;
        var questionViews = [];
        var qi;
        var q;
        var labels;
        var feedback;
        var transcript;
        var transcriptButton;
        var transcriptBox;
        var bookmarkButton;
        var bookmarked;
        var cardEl;
        var passageCard = null;
        var view;
        var i;

        if (index >= batch.length) {
          renderComplete();
          return;
        }

        unit = batch[index];
        isPassage = unit.kind === 'passage';
        answers = {};
        checked = false;
        setText(counter, (index + 1) + '/' + batch.length);
        first = unit.questions[0];

        for (qi = 0; qi < unit.questions.length; qi += 1) {
          q = unit.questions[qi];
          labels = [];
          feedback = el('div', { 'class': 'feedback-slot' });
          transcript = q.explanation && q.explanation.transcript_text ?
            q.explanation.transcript_text : '';
          transcriptBox = null;

          transcriptButton = button(t('drill.showTranscript'), function () {}, 'btn btn-small btn-outline');
          if (transcript) {
            (function (box, trigger) {
              box = el('div', { 'class': 'transcript-box rich-text hidden' });
              renderRichText(box, transcript);
              transcriptBox = box;
              trigger.onclick = function () {
                var hidden = toggleClass(box, 'hidden');
                setText(trigger, hidden ? t('drill.showTranscript') : t('drill.hideTranscript'));
              };
            }(null, transcriptButton));
          } else {
            transcriptButton.style.display = 'none';
          }

          bookmarked = isBookmarked(q.id);
          bookmarkButton = button((bookmarked ? '★ ' : '☆ ') + t(bookmarked ? 'drill.bookmarked' : 'drill.bookmark'), function () {
            var saved = toggleBookmark(q.id);
            setText(bookmarkButton, (saved ? '★ ' : '☆ ') + t(saved ? 'drill.bookmarked' : 'drill.bookmark'));
            toggleClass(bookmarkButton, 'active', saved);
          }, 'btn btn-small btn-outline' + (bookmarked ? ' active' : ''));

          (function (question) {
            var optionWrap = el('div', { 'class': 'options' });
            var optionLabels = buildOptionLabels(question, answers, function (option, currentLabels) {
              if (checked) {
                return;
              }
              answers[question.id] = option.id;
              paintOptions(currentLabels, question.options, answers[question.id], false, question.correct_answer);
              if (checkButton) {
                checkButton.disabled = !hasAnswered(unit.questions, answers);
              }
            });
            for (var k = 0; k < optionLabels.length; k += 1) {
              optionWrap.appendChild(optionLabels[k]);
            }
            labels = optionLabels;

            cardEl = card('question-card', [
              el('div', { 'class': 'question-meta' }, [
                el('span', {
                  'class': 'pill',
                  text: isPassage ? (t('drill.question') + ' ' + (qi + 1)) : t('drill.question')
                }),
                el('span', { 'class': 'spacer' }),
                bookmarkButton
              ]),
              question.images && question.images.length ?
                el('p', { 'class': 'image-note small muted', text: '🖼 ' + question.images.length + ' image(s) — not bundled' }) : null,
              createRichText(question.prompt_html, 'rich-text prompt-text'),
              optionWrap,
              feedback,
              transcriptButton,
              transcriptBox
            ]);

            questionViews.push({
              q: question,
              optionLabels: optionLabels,
              feedback: feedback,
              transcriptButton: transcriptButton,
              transcriptBox: transcriptBox,
              cardEl: cardEl
            });
          }(q));
        }

        checkButton = button(isPassage ? t('drill.checkPassage') : t('drill.check'), function () {
          var vi;
          var question;
          var picked;
          var correct;
          var chosen;
          var answer;

          if (checked) {
            return;
          }
          if (!hasAnswered(unit.questions, answers)) {
            return;
          }
          checked = true;

          for (vi = 0; vi < questionViews.length; vi += 1) {
            view = questionViews[vi];
            question = view.q;
            picked = answers[question.id];
            correct = picked === question.correct_answer;
            recordAnswer(question.id, correct);

            paintOptions(view.optionLabels, question.options, picked, true, question.correct_answer);
            disableOptions(view.optionLabels);

            chosen = findOption(question.options, picked);
            answer = findOption(question.options, question.correct_answer);

            clearChildren(view.feedback);
            view.feedback.appendChild(el('div', {
              'class': 'feedback ' + (correct ? 'ok' : 'bad')
            }, [
              el('strong', { text: correct ? t('drill.correct') : t('drill.incorrect') }),
              correct ? null : el('p', {
                'class': 'small',
                text: t('drill.yourAnswer') + ': ' + optionText(chosen, '—')
              }),
              el('p', {
                'class': 'small',
                text: t('drill.correctAnswer') + ': ' + optionText(answer, '—')
              })
            ]));

            if (question.explanation && question.explanation.transcript_text) {
              view.transcriptButton.style.display = '';
            }
          }

          checkButton.style.display = 'none';
          nextButton.style.display = '';
        }, 'btn btn-primary');
        checkButton.disabled = !hasAnswered(unit.questions, answers);

        nextButton = button(isPassage ? t('drill.nextPassage') : t('drill.next'), advance, 'btn btn-primary');
        nextButton.style.display = 'none';

        if (isPassage) {
          passageCard = card('passage-card', [
            el('div', { 'class': 'row between' }, [
              el('strong', { 'class': 'small', text: t('drill.passageUnit') }),
              el('span', { 'class': 'muted small', text: sessionLabel(questionSession(first)) })
            ]),
            unit.passage.images && unit.passage.images.length ?
              el('p', { 'class': 'image-note small muted', text: '🖼 ' + unit.passage.images.length + ' image(s) — not bundled' }) : null,
            createRichText(unit.passage.text_html, 'rich-text passage-text')
          ]);
        }

        clearChildren(body);
        body.appendChild(el('div', { 'class': 'row between drill-unit-head' }, [
          el('span', {
            'class': 'pill',
            text: (isPassage ? t('drill.passageUnit') : t('drill.question')) + ' ' + (index + 1) + '/' + batch.length
          }),
          el('span', { 'class': 'muted small', text: sessionLabel(questionSession(first)) })
        ]));
        if (passageCard) {
          body.appendChild(passageCard);
        }
        body.appendChild(el('p', {
          'class': 'hint muted small',
          text: t(isPassage && unit.questions.length > 1 ? 'drill.answerAll' : 'drill.tapChoice')
        }));
        for (i = 0; i < questionViews.length; i += 1) {
          body.appendChild(questionViews[i].cardEl);
        }
        body.appendChild(el('div', { 'class': 'drill-actions' }, [checkButton, nextButton]));
      }

      nextBatch();
      renderStep();
      done(null, root);
    }

    if (mondaiId === 'all') {
      loadMondaiSet(level, entry.mondais, function (error, sets) {
        var units = [];
        var questions = [];
        var i;
        if (error) {
          done(error, null);
          return;
        }
        for (i = 0; i < sets.length; i += 1) {
          units = units.concat(sets[i].groups);
          questions = questions.concat(sets[i].questions);
        }
        setup(units, questions, t('drill.shuffle'));
      });
      return;
    }

    var info = findMondai(levels, level, mondaiId);
    if (!info) {
      root.appendChild(el('div', { 'class': 'state-view', text: t('common.error') }));
      done(null, root);
      return;
    }

    loadMondai(level, info, function (error, loaded) {
      if (error) {
        done(error, null);
        return;
      }
      setup(loaded.groups, loaded.questions, info.name_jp);
    });
  }

  /* ---------- timed exam view ---------- */

  function renderExam(route, levels, done) {
    var level = route.level;
    var root = el('div', { 'class': 'page exam-page' });
    var session = findSession(levels, level, route.examId);

    if (!session) {
      root.appendChild(el('div', { 'class': 'state-view', text: t('common.error') }));
      done(null, root);
      return;
    }

    loadExam(level, route.examId, function (error, loaded) {
      var all = loaded ? loaded.questions : [];
      var examUnits = loaded ? loaded.groups : [];
      var groups = groupBySection(all);
      var unitsBySection = { vocabulary: [], grammar: [], reading: [], listening: [] };
      var available = [];
      var saved;
      var selected = [];
      var i;
      var j;
      var section;
      var unit;
      var ordered = [];
      var answers = {};
      var flags = {};
      var current = 0;
      var startedAt = 0;
      var deadline = 0;
      var timerId = null;
      var finished = false;

      if (error) {
        done(error, null);
        return;
      }

      for (i = 0; i < examUnits.length; i += 1) {
        unit = examUnits[i];
        section = sectionOf(unit.questions[0]);
        if (!unitsBySection[section]) {
          unitsBySection[section] = [];
        }
        unitsBySection[section].push(unit);
      }

      for (i = 0; i < SECTIONS.length; i += 1) {
        if (groups[SECTIONS[i]] && groups[SECTIONS[i]].length) {
          available.push(SECTIONS[i]);
        }
      }

      saved = getExamSections(level);
      if (saved) {
        for (i = 0; i < saved.length; i += 1) {
          if (contains(available, saved[i]) && !contains(selected, saved[i])) {
            selected.push(saved[i]);
          }
        }
      } else {
        selected = available.slice();
      }
      if (!selected.length) {
        selected = available.slice();
      }

      setCleanup(function () {
        if (timerId) {
          window.clearInterval(timerId);
          timerId = null;
        }
      });

      function backHeader(title, target) {
        return el('header', { 'class': 'page-header with-back' }, [
          button('‹', function () {
            go(target);
          }, 'icon-btn'),
          el('div', [
            el('h1', { text: title }),
            el('p', { 'class': 'muted', text: sessionLabel(session) })
          ])
        ]);
      }

      function unitHasAnswer(item) {
        var k;
        for (k = 0; k < item.questions.length; k += 1) {
          if (answers[item.questions[k].id] !== undefined) {
            return true;
          }
        }
        return false;
      }

      function renderSetup() {
        var summary = el('p', { 'class': 'muted' });
        var checks = [];
        var checkList;
        var setupCard;

        function updateSummary() {
          var count = 0;
          var minutes;
          for (var k = 0; k < selected.length; k += 1) {
            count += groups[selected[k]].length;
          }
          minutes = examMinutes(level, selected);
          setText(summary, count + ' ' + t('common.questions') + ' · ' + minutes + ' ' + t('exams.minutes'));
        }

        for (i = 0; i < available.length; i += 1) {
          (function (currentSection) {
            var input = el('input', {
              type: 'checkbox',
              checked: contains(selected, currentSection)
            });
            bindEvent(input, 'change', function () {
              if (input.checked) {
                if (!contains(selected, currentSection)) {
                  selected.push(currentSection);
                }
              } else {
                selected = filter(selected, function (item) {
                  return item !== currentSection;
                });
              }
              setExamSections(level, selected);
              updateSummary();
            });
            checks.push(el('label', { 'class': 'check-row' }, [
              input,
              el('span', {
                text: t('section.' + currentSection) + ' (' + groups[currentSection].length + ')'
              })
            ]));
          }(available[i]));
        }

        updateSummary();
        checkList = el('div', { 'class': 'check-list' }, checks);
        setupCard = card('setup-card', [
          session.partial ? pill(t('exams.partial'), 'warn') : null,
          el('h2', { text: t('exams.sections') }),
          checkList,
          summary,
          button(t('exams.start'), startExam, 'btn btn-primary')
        ]);

        clearChildren(root);
        root.appendChild(backHeader(t('exams.title'), '/exams/' + level));
        root.appendChild(setupCard);
      }

      function startExam() {
        var k;
        ordered = [];
        for (k = 0; k < selected.length; k += 1) {
          ordered = ordered.concat(unitsBySection[selected[k]] || []);
        }
        if (!ordered.length) {
          toast(t('exams.noQuestions'));
          return;
        }
        answers = {};
        flags = {};
        current = 0;
        finished = false;
        startedAt = Legacy.now();
        deadline = startedAt + examMinutes(level, selected) * 60 * 1000;
        renderRunning();
      }

      function renderRunning() {
        var timer = el('span', { 'class': 'pill timer' });
        var body = el('div');
        var sheet = el('div', { 'class': 'answer-sheet' });
        var headerBar = el('header', { 'class': 'exam-bar' }, [
          el('div', [
            el('strong', { text: sessionLabel(session) }),
            el('p', { 'class': 'muted small', text: all.length + ' ' + t('common.questions') })
          ]),
          timer,
          button(t('exams.submit'), function () {
            if (confirmAction(t('exams.submitConfirm'))) {
              finish(false);
            }
          }, 'btn btn-small btn-primary')
        ]);

        clearChildren(root);
        root.appendChild(el('div', { 'class': 'exam-running' }, [
          headerBar,
          el('div', { 'class': 'exam-layout' }, [body, sheet])
        ]));

        function updateTimer() {
          var remaining = Math.max(0, deadline - Legacy.now());
          setText(timer, t('exams.countDown') + ' ' + formatDuration(remaining));
          toggleClass(timer, 'danger', remaining < 60000);
          if (remaining <= 0) {
            finish(true);
          }
        }

        function renderSheet() {
          var grid = el('div', { 'class': 'sheet-grid' });
          var k;
          var item;
          var classes;
          var navButton;

          for (k = 0; k < ordered.length; k += 1) {
            item = ordered[k];
            classes = ['sheet-btn'];
            if (unitHasAnswer(item)) {
              classes.push('answered');
            }
            if (flags[item.id]) {
              classes.push('flagged');
            }
            if (k === current) {
              classes.push('current');
            }
            navButton = button(String(k + 1), (function (position) {
              return function () {
                current = position;
                renderCurrent();
              };
            }(k)), classes.join(' '));
            navButton.title = (item.kind === 'passage' ? t('drill.passageUnit') : t('exams.questionNav')) +
              ' ' + (k + 1) + ' · ' + item.questions.length + ' ' + t('common.questions');
            grid.appendChild(navButton);
          }

          clearChildren(sheet);
          sheet.appendChild(el('strong', { 'class': 'small', text: t('exams.questionNav') }));
          sheet.appendChild(grid);
        }

        function renderCurrent() {
          var unit = ordered[current];
          var isPassage = unit.kind === 'passage';
          var questionViews = [];
          var flagButton;
          var unitHead;
          var questionChildren;
          var k;
          var q;
          var optionWrap;
          var optionLabels;
          var view;

          for (k = 0; k < unit.questions.length; k += 1) {
            q = unit.questions[k];
            optionWrap = el('div', { 'class': 'options' });
            optionLabels = buildOptionLabels(q, answers, (function (question, wrap) {
              return function (option, currentLabels) {
                answers[question.id] = option.id;
                paintOptions(currentLabels, question.options, option.id, false, question.correct_answer);
                renderSheet();
              };
            }(q, optionWrap)));

            for (var z = 0; z < optionLabels.length; z += 1) {
              optionWrap.appendChild(optionLabels[z]);
            }

            questionViews.push({ q: q, options: optionWrap });
          }

          flagButton = button(
            flags[unit.id] ? '⚑ ' + t('exams.flagged') : '⚑ ' + t('exams.flag'),
            function () {
              if (flags[unit.id]) {
                delete flags[unit.id];
              } else {
                flags[unit.id] = true;
              }
              renderCurrent();
            },
            'btn btn-small ' + (flags[unit.id] ? 'btn-primary' : 'btn-outline')
          );

          unitHead = el('div', { 'class': 'row between exam-unit-head' }, [
            el('div', {}, [
              el('span', {
                'class': 'pill',
                text: (isPassage ? t('drill.passageUnit') : t('exams.questionNav')) +
                  ' ' + (current + 1) + '/' + ordered.length
              }),
              el('span', {
                'class': 'muted small exam-unit-count',
                text: unit.questions.length + ' ' + t('common.questions')
              })
            ]),
            flagButton
          ]);

          clearChildren(body);
          body.appendChild(unitHead);

          if (isPassage) {
            body.appendChild(card('passage-card exam-passage-card', [
              el('div', { 'class': 'row between' }, [
                el('strong', { 'class': 'small', text: t('drill.passageUnit') }),
                el('span', { 'class': 'muted small', text: sessionLabel(session) })
              ]),
              unit.passage.images && unit.passage.images.length ?
                el('p', {
                  'class': 'image-note small muted',
                  text: '🖼 ' + unit.passage.images.length + ' image(s) — not bundled'
                }) : null,
              createRichText(
                unit.passage.text_html || unit.passage.text_plain,
                'rich-text passage-text'
              )
            ]));
          }

          for (k = 0; k < questionViews.length; k += 1) {
            view = questionViews[k];
            questionChildren = [
              el('div', { 'class': 'question-meta' }, [
                el('span', {
                  'class': 'pill',
                  text: isPassage && unit.questions.length > 1 ?
                    (t('drill.question') + ' ' + (k + 1) + '/' + unit.questions.length) :
                    t('drill.question')
                })
              ])
            ];
            if (view.q.images && view.q.images.length) {
              questionChildren.push(el('p', {
                'class': 'image-note muted small',
                text: '🖼 ' + view.q.images.length + ' image(s) — not bundled'
              }));
            }
            questionChildren.push(createRichText(view.q.prompt_html, 'rich-text prompt-text'));
            questionChildren.push(view.options);
            body.appendChild(card('question-card', questionChildren));
          }

          body.appendChild(el('div', { 'class': 'drill-actions' }, [
            button(t('common.back'), function () {
              current = Math.max(0, current - 1);
              renderCurrent();
            }, 'btn btn-outline'),
            button(t('drill.next'), function () {
              current = Math.min(ordered.length - 1, current + 1);
              renderCurrent();
            }, 'btn btn-primary')
          ]));

          renderSheet();
        }

        updateTimer();
        if (timerId) {
          window.clearInterval(timerId);
        }
        timerId = window.setInterval(updateTimer, 1000);
        setCleanup(function () {
          if (timerId) {
            window.clearInterval(timerId);
            timerId = null;
          }
        });

        renderCurrent();
      }

      function finish(timedOut) {
        var duration;
        var flat = [];
        var score;
        var sectionRows = [];
        var reviewCards = [];
        var reviewNumber = 0;
        var k;
        var m;
        var unit;
        var q;
        var picked;
        var correct;
        var transcript;
        var transcriptBox;
        var transcriptButton;
        var items;
        var right;
        var prefix;

        if (finished) {
          return;
        }
        finished = true;

        if (timerId) {
          window.clearInterval(timerId);
          timerId = null;
        }

        duration = Legacy.now() - startedAt;
        for (k = 0; k < ordered.length; k += 1) {
          flat = flat.concat(ordered[k].questions);
        }
        score = scoreExam(flat, answers);

        for (k = 0; k < flat.length; k += 1) {
          q = flat[k];
          if (answers[q.id] !== undefined) {
            recordAnswer(q.id, answers[q.id] === q.correct_answer);
          }
        }

        for (k = 0; k < available.length; k += 1) {
          section = available[k];
          prefix = section === 'vocabulary' ? 'vocab' : section;
          items = [];
          for (var n = 0; n < flat.length; n += 1) {
            if (String(flat[n].mondai_id || '').indexOf(prefix) === 0) {
              items.push(flat[n]);
            }
          }
          if (!items.length) {
            continue;
          }
          right = 0;
          for (var p = 0; p < items.length; p += 1) {
            if (answers[items[p].id] === items[p].correct_answer) {
              right += 1;
            }
          }
          sectionRows.push(el('div', { 'class': 'breakdown-row' }, [
            el('span', { text: t('section.' + section) }),
            el('strong', { text: right + '/' + items.length })
          ]));
        }

        for (k = 0; k < ordered.length; k += 1) {
          unit = ordered[k];

          if (unit.kind === 'passage') {
            reviewCards.push(card('review-passage-card', [
              el('div', { 'class': 'row between' }, [
                el('strong', { 'class': 'small', text: t('drill.passageUnit') }),
                el('span', { 'class': 'muted small', text: sessionLabel(session) })
              ]),
              unit.passage.images && unit.passage.images.length ?
                el('p', {
                  'class': 'image-note small muted',
                  text: '🖼 ' + unit.passage.images.length + ' image(s) — not bundled'
                }) : null,
              createRichText(
                unit.passage.text_html || unit.passage.text_plain,
                'rich-text passage-text'
              )
            ]));
          }

          for (m = 0; m < unit.questions.length; m += 1) {
            q = unit.questions[m];
            reviewNumber += 1;
            picked = findOption(q.options, answers[q.id]);
            correct = findOption(q.options, q.correct_answer);
            transcript = q.explanation && q.explanation.transcript_text ?
              q.explanation.transcript_text : '';
            transcriptBox = null;
            transcriptButton = button(t('drill.showTranscript'), function () {}, 'btn btn-small btn-outline');
            transcriptButton.style.display = transcript ? '' : 'none';

            if (transcript) {
              (function (box, trigger) {
                box = el('div', { 'class': 'transcript-box rich-text hidden' });
                renderRichText(box, transcript);
                transcriptBox = box;
                trigger.onclick = function () {
                  var hidden = toggleClass(box, 'hidden');
                  setText(trigger, hidden ? t('drill.showTranscript') : t('drill.hideTranscript'));
                };
              }(null, transcriptButton));
            }

            reviewCards.push(card('review-card', [
              el('div', { 'class': 'row between' }, [
                el('span', { 'class': 'pill', text: String(reviewNumber) }),
                el('span', {
                  'class': answers[q.id] === q.correct_answer ? 'good-text' : 'bad-text',
                  text: answers[q.id] === q.correct_answer ? t('drill.correct') : t('drill.incorrect')
                })
              ]),
              createRichText(q.prompt_html, 'rich-text small-text'),
              el('p', {
                'class': 'small',
                text: t('exams.yourAnswer') + ': ' + (picked ? optionText(picked, '—') : t('exams.unanswered'))
              }),
              el('p', {
                'class': 'small',
                text: t('exams.correctAnswer') + ': ' + optionText(correct, '—')
              }),
              transcriptButton,
              transcriptBox
            ]));
          }
        }

        clearChildren(root);
        root.appendChild(backHeader(t('exams.result'), '/exams/' + level));
        root.appendChild(card('result-card', [
          timedOut ? pill(t('exams.timeUp'), 'warn') : null,
          el('div', { 'class': 'result-grid' }, [
            el('div', [
              el('span', { 'class': 'muted small', text: t('exams.score') }),
              el('strong', { text: score.points + '/' + score.maxPoints })
            ]),
            el('div', [
              el('span', { 'class': 'muted small', text: t('exams.accuracy') }),
              el('strong', { text: score.accuracy + '%' })
            ]),
            el('div', [
              el('span', { 'class': 'muted small', text: t('exams.duration') }),
              el('strong', { text: formatDuration(duration) })
            ]),
            el('div', [
              el('span', { 'class': 'muted small', text: t('progress.correct') }),
              el('strong', { text: score.correct + '/' + score.total })
            ])
          ]),
          el('h3', { text: t('exams.bySection') }),
          el('div', { 'class': 'breakdown' }, sectionRows),
          el('div', { 'class': 'card-actions' }, [
            button(t('exams.retake'), function () {
              go('/exam/' + level + '/' + session.exam_id);
            }, 'btn btn-primary'),
            button(t('exams.backList'), function () {
              go('/exams/' + level);
            }, 'btn btn-outline')
          ])
        ]));
        root.appendChild(el('h2', { 'class': 'section-heading', text: t('exams.review') }));
        for (k = 0; k < reviewCards.length; k += 1) {
          root.appendChild(reviewCards[k]);
        }
        window.scrollTo(0, 0);
      }

      renderSetup();
      done(null, root);
    });
  }

  /* ---------- listening view ---------- */

  function audioKey(level, examId) {
    return level + ':' + examId;
  }

  function isListeningQuestion(question) {
    return String(question.mondai_id || '').indexOf('listening') === 0;
  }

  function renderListening(route, levels, done) {
    var level = route.level;
    var mondaiFilter = route.query.get('mondai');
    var root = el('div', { 'class': 'page' });
    var levelEntry = levels[level];
    var i;
    var info;

    root.appendChild(el('header', { 'class': 'page-header with-back' }, [
      button('‹', function () {
        go('/exams/' + level);
      }, 'icon-btn'),
      el('div', [
        el('h1', { text: t('listening.title') }),
        el('p', { 'class': 'muted', text: t('listening.selectExam') })
      ])
    ]));

    if (!levelEntry) {
      root.appendChild(el('div', { 'class': 'state-view', text: t('common.error') }));
      done(null, root);
      return;
    }

    if (!route.examId) {
      info = mondaiFilter ? findMondai(levels, level, mondaiFilter) : null;
      if (info) {
        setText(root.getElementsByTagName('p')[0], info.name_jp);
      }

      var sessions = [];
      var session;
      var count;
      for (i = 0; i < levelEntry.sessions.length; i += 1) {
        session = levelEntry.sessions[i];
        if (!session.has_listening) {
          continue;
        }
        if (mondaiFilter) {
          count = session.mondai_counts ? (session.mondai_counts[mondaiFilter] || 0) : 0;
          if (!count) {
            continue;
          }
        }
        sessions.push(session);
      }

      for (i = 0; i < sessions.length; i += 1) {
        session = sessions[i];
        root.appendChild(card('exam-row', [
          el('div', {}, [
            el('strong', { text: sessionLabel(session) }),
            el('p', {
              'class': 'muted small',
              text: (session.sections && session.sections.listening ? session.sections.listening : 0) +
                ' ' + t('common.questions') + ' · ' + (session.listening_track_layout || '')
            })
          ]),
          button(t('home.practice'), (function (examId) {
            return function () {
              go('/listening/' + level + '/' + examId);
            };
          }(session.exam_id)), 'btn btn-small btn-primary')
        ]));
      }

      if (!sessions.length) {
        root.appendChild(el('p', { 'class': 'muted', text: t('listening.noListening') }));
      }
      done(null, root);
      return;
    }

    var activeSession = findSession(levels, level, route.examId);
    if (!activeSession || !activeSession.has_listening) {
      root.appendChild(el('p', { 'class': 'muted', text: t('listening.noListening') }));
      done(null, root);
      return;
    }

    loadExam(level, route.examId, function (error, loaded) {
      var all = loaded ? loaded.questions : [];
      var questions = [];
      var driveUrls = [];
      var key = audioKey(level, route.examId);
      var objectUrl = null;
      var urlApi = objectUrlApi();
      var audioEnabled = supportsAudio();
      var audio = null;
      var sourceLabel = el('span', { 'class': 'pill', text: t('listening.noAudio') });
      var fileInput = null;
      var source;
      var audioCard;
      var cardActions;
      var trackButtons = [];
      var j;
      var q;
      var answerKeys = {};
      var groups = [];
      var submitButton;
      var testBody;
      var labels;

      if (error) {
        done(error, null);
        return;
      }

      for (j = 0; j < all.length; j += 1) {
        if (isListeningQuestion(all[j])) {
          questions.push(all[j]);
          if (all[j].media && all[j].media.audio_url && !contains(driveUrls, all[j].media.audio_url)) {
            driveUrls.push(all[j].media.audio_url);
          }
        }
      }

      if (!questions.length) {
        root.appendChild(el('p', { 'class': 'muted', text: t('listening.noListening') }));
        done(null, root);
        return;
      }

      setCleanup(function () {
        if (objectUrl && urlApi) {
          urlApi.revokeObjectURL(objectUrl);
          objectUrl = null;
        }
      });

      if (audioEnabled) {
        audio = el('audio', { controls: 'controls', preload: 'none' });
      }

      function attachFile(file) {
        if (!file || !audio) {
          return;
        }
        if (!urlApi) {
          setText(sourceLabel, t('listening.audioUnsupported'));
          return;
        }
        if (objectUrl) {
          urlApi.revokeObjectURL(objectUrl);
        }
        objectUrl = urlApi.createObjectURL(file);
        audio.src = objectUrl;
        setText(sourceLabel, t('listening.fileSource') + ': ' + file.name);
        addClass(sourceLabel, 'done');
        setAudioSource(key, { kind: 'file', name: file.name });
      }

      if (audioEnabled) {
        fileInput = el('input', { type: 'file', accept: 'audio/*', 'class': 'hidden' });
        bindEvent(fileInput, 'change', function () {
          attachFile(fileInput.files && fileInput.files[0]);
        });
      }

      source = getAudioSource(key);
      if (source && source.kind === 'drive') {
        setText(sourceLabel, t('listening.driveSource'));
      }

      for (j = 0; j < driveUrls.length; j += 1) {
        (function (url, position) {
          var link = el('a', {
            'class': 'btn btn-small btn-outline',
            href: url,
            target: '_blank',
            rel: 'noopener',
            text: t('listening.openDrive') + ' ' + (position + 1)
          });
          bindEvent(link, 'click', function () {
            setAudioSource(key, { kind: 'drive' });
            setText(sourceLabel, t('listening.driveSource'));
          });
          trackButtons.push(link);
        }(driveUrls[j], j));
      }

      cardActions = [
        audioEnabled && urlApi ? button(t('listening.chooseFile'), function () {
          if (fileInput) {
            fileInput.click();
          }
        }, 'btn btn-small btn-primary') : null
      ];

      for (j = 0; j < trackButtons.length; j += 1) {
        cardActions.push(trackButtons[j]);
      }

      if (audioEnabled) {
        cardActions.push(button(t('listening.detach'), function () {
          if (!audio) {
            return;
          }
          if (objectUrl && urlApi) {
            urlApi.revokeObjectURL(objectUrl);
            objectUrl = null;
          }
          audio.removeAttribute('src');
          if (audio.load) {
            audio.load();
          }
          if (fileInput) {
            fileInput.value = '';
          }
          clearAudioSource(key);
          setText(sourceLabel, t('listening.noAudio'));
          removeClass(sourceLabel, 'done');
        }, 'btn btn-small btn-ghost'));
      }
      if (fileInput) {
        cardActions.push(fileInput);
      }

      audioCard = card('audio-card', [
        el('div', { 'class': 'row between' }, [
          el('strong', { text: t('listening.fullTest') + ' · ' + sessionLabel(activeSession) }),
          sourceLabel
        ]),
        audio,
        !audioEnabled ? el('p', { 'class': 'muted small', text: t('listening.audioUnsupported') }) : null,
        el('div', { 'class': 'card-actions wrap' }, cardActions),
        driveUrls.length ? el('p', {
          'class': 'muted small',
          text: t('listening.audioFallback') + ' (' + driveUrls.length + ')'
        }) : null,
        el('p', { 'class': 'muted small', text: t('listening.hint') })
      ]);

      root.appendChild(audioCard);

      for (j = 0; j < questions.length; j += 1) {
        q = questions[j];
        if (!groups.length || groups[groups.length - 1].mondaiId !== q.mondai_id) {
          groups.push({ mondaiId: q.mondai_id, questions: [] });
        }
        groups[groups.length - 1].questions.push(q);
      }

      testBody = el('div', { 'class': 'listening-test' });
      submitButton = button(t('listening.submit'), submit, 'btn btn-primary');
      submitButton.disabled = true;

      for (j = 0; j < groups.length; j += 1) {
        info = findMondai(levels, level, groups[j].mondaiId);
        testBody.appendChild(el('h2', {
          'class': 'section-heading',
          text: info ? info.name_jp : groups[j].mondaiId
        }));

        for (var k = 0; k < groups[j].questions.length; k += 1) {
          (function (question) {
            var optionWrap = el('div', { 'class': 'options' });
            var bookmarkButton = button(
              isBookmarked(question.id) ? '★' : '☆',
              function () {
                var saved = toggleBookmark(question.id);
                setText(bookmarkButton, saved ? '★' : '☆');
              },
              'icon-btn'
            );

            labels = buildOptionLabels(question, answerKeys, function (option, currentLabels) {
              answerKeys[question.id] = option.id;
              paintOptions(currentLabels, question.options, option.id, false, question.correct_answer);
              submitButton.disabled = !hasAnswered(questions, answerKeys);
            });

            for (var z = 0; z < labels.length; z += 1) {
              optionWrap.appendChild(labels[z]);
            }

            testBody.appendChild(card('question-card listening-question', [
              el('div', { 'class': 'row between' }, [
                el('span', {
                  'class': 'pill',
                  text: t('drill.question') + ' ' + (question.order || (k + 1))
                }),
                bookmarkButton
              ]),
              question.images && question.images.length ?
                el('p', { 'class': 'image-note muted small', text: t('listening.audioMissing') }) : null,
              createRichText(question.prompt_html, 'rich-text prompt-text'),
              optionWrap
            ]));
          }(groups[j].questions[k]));
        }
      }

      root.appendChild(testBody);
      root.appendChild(el('p', { 'class': 'hint muted small', text: t('listening.answerAll') }));
      root.appendChild(el('div', { 'class': 'drill-actions' }, [submitButton]));

      function submit() {
        var score;
        var review = [];
        var m;
        var question;
        var picked;
        var correct;
        var transcript;
        var transcriptBox;
        var reviewChildren;

        if (!hasAnswered(questions, answerKeys)) {
          return;
        }

        for (m = 0; m < questions.length; m += 1) {
          recordAnswer(questions[m].id, answerKeys[questions[m].id] === questions[m].correct_answer);
        }
        score = scoreExam(questions, answerKeys);

        for (m = 0; m < questions.length; m += 1) {
          question = questions[m];
          picked = findOption(question.options, answerKeys[question.id]);
          correct = findOption(question.options, question.correct_answer);
          transcript = question.explanation && question.explanation.transcript_text ?
            question.explanation.transcript_text : '';
          transcriptBox = transcript ? el('div', { 'class': 'transcript-box rich-text' }) : null;
          if (transcriptBox) {
            renderRichText(transcriptBox, transcript);
          }
          reviewChildren = [
            el('div', { 'class': 'row between' }, [
              el('span', { 'class': 'pill', text: t('drill.question') + ' ' + (question.order || (m + 1)) }),
              el('span', {
                'class': answerKeys[question.id] === question.correct_answer ? 'good-text' : 'bad-text',
                text: answerKeys[question.id] === question.correct_answer ? t('drill.correct') : t('drill.incorrect')
              })
            ]),
            createRichText(question.prompt_html, 'rich-text small-text'),
            el('p', {
              'class': 'small',
              text: t('exams.yourAnswer') + ': ' + (picked ? optionText(picked, '—') : '—')
            }),
            el('p', {
              'class': 'small',
              text: t('exams.correctAnswer') + ': ' + optionText(correct, '—')
            }),
            transcriptBox
          ];
          review.push(card('review-card', reviewChildren));
        }

        clearChildren(root);
        root.appendChild(el('header', { 'class': 'page-header with-back' }, [
          button('‹', function () {
            go('/exams/' + level);
          }, 'icon-btn'),
          el('div', [
            el('h1', { text: t('listening.result') }),
            el('p', { 'class': 'muted', text: sessionLabel(activeSession) })
          ])
        ]));
        root.appendChild(card('result-card', [
          el('div', { 'class': 'result-grid' }, [
            el('div', [
              el('span', { 'class': 'muted small', text: t('exams.score') }),
              el('strong', { text: score.points + '/' + score.maxPoints })
            ]),
            el('div', [
              el('span', { 'class': 'muted small', text: t('exams.accuracy') }),
              el('strong', { text: score.accuracy + '%' })
            ]),
            el('div', [
              el('span', { 'class': 'muted small', text: t('progress.correct') }),
              el('strong', { text: score.correct + '/' + score.total })
            ])
          ]),
          el('div', { 'class': 'card-actions' }, [
            button(t('exams.retake'), function () {
              go('/listening/' + level + '/' + route.examId);
            }, 'btn btn-primary'),
            button(t('exams.backList'), function () {
              go('/exams/' + level);
            }, 'btn btn-outline')
          ])
        ]));
        root.appendChild(el('h2', { 'class': 'section-heading', text: t('exams.review') }));
        for (m = 0; m < review.length; m += 1) {
          root.appendChild(review[m]);
        }
        window.scrollTo(0, 0);
      }

      done(null, root);
    });
  }

  /* ---------- progress view ---------- */

  function historyValues() {
    var out = [];
    var keys = objectKeys(state.history);
    var i;
    for (i = 0; i < keys.length; i += 1) {
      out.push(state.history[keys[i]]);
    }
    return out;
  }

  function renderProgress(route, levels, done) {
    getMondaiIndex(function (error, index) {
      var stats;
      var values;
      var answered;
      var correct;
      var mistakes;
      var accuracy;
      var root;
      var tabs = ['overview', 'mistakes', 'bookmarked'];
      var active = 'overview';
      var tabBar;
      var content;
      var i;
      var j;
      var k;

      if (error) {
        done(error, null);
        return;
      }

      stats = computeMondaiStats(index);
      values = historyValues();
      answered = values.length;
      correct = 0;
      mistakes = 0;
      for (i = 0; i < values.length; i += 1) {
        if (values[i].c === 1) {
          correct += 1;
        } else {
          mistakes += 1;
        }
      }
      accuracy = answered ? Math.round((correct / answered) * 100) : 0;

      root = el('div', { 'class': 'page' });
      root.appendChild(header(t('progress.title')));
      tabBar = el('div', { 'class': 'tabs' });
      content = el('div', { 'class': 'tab-content' });
      root.appendChild(tabBar);
      root.appendChild(content);

      function locate(questionId) {
        var level;
        var levelIndex;
        var mondaiId;
        var ids;
        for (var a = 0; a < LEVELS.length; a += 1) {
          level = LEVELS[a];
          levelIndex = index[level] || {};
          for (mondaiId in levelIndex) {
            if (!hasOwn(levelIndex, mondaiId)) {
              continue;
            }
            ids = levelIndex[mondaiId];
            if (contains(ids, questionId)) {
              return { level: level, mondaiId: mondaiId };
            }
          }
        }
        return null;
      }

      function renderTab() {
        var buttons = [];
        var rows = [];
        var items = [];
        var level;
        var info;
        var stat;
        var found;
        var item;
        var clearButton;

        for (var b = 0; b < tabs.length; b += 1) {
          (function (tab) {
            buttons.push(button(t('progress.' + tab), function () {
              active = tab;
              renderTab();
            }, 'tab ' + (active === tab ? 'active' : '')));
          }(tabs[b]));
        }
        clearChildren(tabBar);
        for (b = 0; b < buttons.length; b += 1) {
          tabBar.appendChild(buttons[b]);
        }

        if (active === 'overview') {
          for (i = 0; i < LEVELS.length; i += 1) {
            level = LEVELS[i];
            items = [];
            for (j = 0; j < levels[level].mondais.length; j += 1) {
              info = levels[level].mondais[j];
              stat = stats[level][info.mondai_id];
              if (stat && stat.answered > 0) {
                items.push({ info: info, stat: stat });
              }
            }
            if (!items.length) {
              continue;
            }
            rows.push(el('h3', { 'class': 'section-heading', text: level }));
            for (j = 0; j < items.length; j += 1) {
              rows.push(el('div', { 'class': 'mondai-row' }, [
                el('div', { 'class': 'row between' }, [
                  el('span', { text: items[j].info.name_jp }),
                  el('span', {
                    'class': 'muted small',
                    text: items[j].stat.answered + '/' + items[j].stat.total + ' · ' +
                      Math.round((items[j].stat.correct / items[j].stat.answered) * 100) + '%'
                  })
                ]),
                progressBar(items[j].stat.answered / items[j].stat.total)
              ]));
            }
          }

          clearChildren(content);
          content.appendChild(card('stats-card', [
            el('div', { 'class': 'result-grid' }, [
              el('div', [
                el('span', { 'class': 'muted small', text: t('progress.answered') }),
                el('strong', { text: String(answered) })
              ]),
              el('div', [
                el('span', { 'class': 'muted small', text: t('progress.correct') }),
                el('strong', { text: String(correct) })
              ]),
              el('div', [
                el('span', { 'class': 'muted small', text: t('progress.accuracy') }),
                el('strong', { text: accuracy + '%' })
              ]),
              el('div', [
                el('span', { 'class': 'muted small', text: t('progress.mistakes') }),
                el('strong', { text: String(mistakes) })
              ])
            ])
          ]));
          content.appendChild(card('review-shortcut', [
            el('strong', { text: t('progress.mistakes') }),
            el('p', { 'class': 'muted small', text: String(mistakes) }),
            button(t('progress.reviewType'), function () {
              go('/drill/' + state.level + '/all?mode=mistakes');
            }, 'btn btn-small btn-primary')
          ]));
          for (k = 0; k < rows.length; k += 1) {
            content.appendChild(rows[k]);
          }
          return;
        }

        if (active === 'mistakes') {
          items = [];
          for (i = 0; i < LEVELS.length; i += 1) {
            level = LEVELS[i];
            for (j = 0; j < levels[level].mondais.length; j += 1) {
              info = levels[level].mondais[j];
              stat = stats[level][info.mondai_id];
              if (!stat || !stat.mistakes) {
                continue;
              }
              (function (currentLevel, currentInfo, currentStat) {
                items.push(card('mistake-row', [
                  el('div', {}, [
                    el('div', { 'class': 'row wrap' }, [
                      pill(currentLevel),
                      el('strong', { text: currentInfo.name_jp })
                    ]),
                    el('p', {
                      'class': 'muted small',
                      text: currentStat.mistakes + ' ' + t('progress.mistakes')
                    })
                  ]),
                  button(t('progress.reviewType'), function () {
                    go('/drill/' + currentLevel + '/' + encodeURIComponent(currentInfo.mondai_id) + '?mode=mistakes');
                  }, 'btn btn-small btn-outline')
                ]));
              }(level, info, stat));
            }
          }
          clearChildren(content);
          if (items.length) {
            for (k = 0; k < items.length; k += 1) {
              content.appendChild(items[k]);
            }
          } else {
            content.appendChild(emptyState(t('progress.noMistakes')));
          }
          return;
        }

        items = [];
        for (i = 0; i < state.bookmarks.length; i += 1) {
          found = locate(state.bookmarks[i]);
          info = found ? findMondai(levels, found.level, found.mondaiId) : null;
          item = (function (questionId, location, mondaiInfo) {
            return card('bookmark-row', [
              el('div', {}, [
                el('div', { 'class': 'row wrap' }, [
                  location ? pill(location.level) : null,
                  el('strong', { text: mondaiInfo ? mondaiInfo.name_jp : questionId })
                ]),
                el('p', { 'class': 'muted small mono', text: questionId })
              ]),
              location ? button(t('progress.practiceType'), function () {
                go('/drill/' + location.level + '/' + encodeURIComponent(location.mondaiId));
              }, 'btn btn-small btn-outline') : null
            ]);
          }(state.bookmarks[i], found, info));
          items.push(item);
        }

        clearChildren(content);
        if (items.length) {
          for (k = 0; k < items.length; k += 1) {
            content.appendChild(items[k]);
          }
        } else {
          content.appendChild(emptyState(t('progress.noBookmarks')));
        }
        if (state.bookmarks.length) {
          clearButton = button(t('progress.clearBookmarks'), function () {
            if (window.confirm(t('progress.clearBookmarks') + '?')) {
              clearBookmarks();
              renderTab();
            }
          }, 'btn btn-small btn-ghost');
          content.appendChild(clearButton);
        }
      }

      renderTab();
      done(null, root);
    });
  }

  /* ---------- settings view ---------- */

  function renderSettings(route, levels, done) {
    var st = getState();
    var root = el('div', { 'class': 'page' });
    var languageButtons = [];
    var levelButtons = [];
    var fontButtons = [];
    var values = historyValues();
    var answered = values.length;
    var correct = 0;
    var mistakes = 0;
    var i;

    for (i = 0; i < values.length; i += 1) {
      if (values[i].c === 1) {
        correct += 1;
      } else {
        mistakes += 1;
      }
    }

    root.appendChild(header(t('settings.title')));

    for (i = 0; i < LANGUAGES.length; i += 1) {
      (function (code, label) {
        languageButtons.push(button(label, function () {
          setLang(code);
          render();
        }, 'btn btn-small ' + (getLang() === code ? 'btn-primary' : 'btn-outline')));
      }(LANGUAGES[i][0], LANGUAGES[i][1]));
    }

    for (i = 0; i < LEVELS.length; i += 1) {
      (function (level) {
        levelButtons.push(button(level, function () {
          patchState({ level: level });
          render();
        }, 'btn btn-small ' + (st.level === level ? 'btn-primary' : 'btn-outline')));
      }(LEVELS[i]));
    }

    for (i = 0; i < 3; i += 1) {
      (function (scale) {
        fontButtons.push(button(scale + '×', function () {
          patchState({ fontScale: scale });
          applyFontScale();
          render();
        }, 'btn btn-small ' + (st.fontScale === scale ? 'btn-primary' : 'btn-outline')));
      }([1, 1.15, 1.3][i]));
    }

    root.appendChild(card('settings-card', [
      el('h2', { text: t('settings.language') }),
      el('div', { 'class': 'button-row' }, languageButtons)
    ]));
    root.appendChild(card('settings-card', [
      el('h2', { text: t('settings.level') }),
      el('div', { 'class': 'button-row' }, levelButtons)
    ]));
    root.appendChild(card('settings-card', [
      el('h2', { text: t('settings.font') }),
      el('div', { 'class': 'button-row' }, fontButtons)
    ]));
    root.appendChild(card('settings-card', [
      el('h2', { text: t('settings.data') }),
      el('div', { 'class': 'data-list' }, [
        el('div', [
          el('span', { 'class': 'muted', text: t('settings.answered') }),
          el('strong', { text: answered + ' (' + correct + ' ' + t('progress.correct').toLowerCase() + ')' })
        ]),
        el('div', [
          el('span', { 'class': 'muted', text: t('settings.bookmarks') }),
          el('strong', { text: String(state.bookmarks.length) })
        ]),
        el('div', [
          el('span', { 'class': 'muted', text: t('settings.mistakes') }),
          el('strong', { text: String(mistakes) })
        ])
      ]),
      !Legacy.storage.isPersistent() ?
        el('p', { 'class': 'muted small', text: t('settings.memoryOnly') }) : null,
      button(t('settings.reset'), function () {
        if (!window.confirm(t('settings.resetConfirm'))) {
          return;
        }
        resetAll();
        applyFontScale();
        render();
      }, 'btn btn-danger btn-small')
    ]));
    root.appendChild(card('settings-card', [
      el('h2', { text: t('settings.about') }),
      pill('JLPT Dojo'),
      el('p', { 'class': 'muted small', text: t('settings.sourceNote') })
    ]));

    done(null, root);
  }

  /* ---------- lifecycle ---------- */

  var currentCleanup = null;

  function setCleanup(fn) {
    currentCleanup = typeof fn === 'function' ? fn : null;
  }

  function runCleanup() {
    if (currentCleanup) {
      try {
        currentCleanup();
      } catch (cleanupError) {
        /* A broken view cleanup must not stop the next route. */
      }
      currentCleanup = null;
    }
  }

  /* ---------- main shell / router wiring ---------- */

  var app = document.getElementById('app');
  var renderToken = 0;

  var views = {
    home: renderHome,
    drill: renderDrill,
    listening: renderListening,
    exams: renderExams,
    exam: renderExam,
    progress: renderProgress,
    settings: renderSettings
  };

  function renderNotFound(route, levels, done) {
    done(null, el('div', { 'class': 'state-view' }, [
      el('p', { text: '404' }),
      button(t('drill.backHome'), function () {
        go('/');
      }, 'btn')
    ]));
  }

  function navFor(route) {
    if (route.name === 'drill' || route.name === 'home') {
      return 'study';
    }
    if (route.name === 'exams' || route.name === 'exam' || route.name === 'listening') {
      return 'exams';
    }
    return route.name;
  }

  function applyFontScale() {
    var scale = getState().fontScale || 1;
    var fontButton = document.getElementById('font-btn');
    if (document.body) {
      document.body.style.zoom = String(scale);
    }
    if (fontButton) {
      setText(fontButton, scale === 1 ? 'A' : 'A+');
      fontButton.setAttribute('aria-label', t('settings.font') + ' ' + scale);
    }
  }

  function updateChrome(route) {
    var levelButtons = qsa('.level-btn');
    var navItems = qsa('.nav-item');
    var i18nNodes = qsa('[data-i18n]');
    var langButton = document.getElementById('lang-btn');
    var i;

    for (i = 0; i < levelButtons.length; i += 1) {
      toggleClass(levelButtons[i], 'active', levelButtons[i].getAttribute('data-level') === getState().level);
    }
    for (i = 0; i < navItems.length; i += 1) {
      toggleClass(navItems[i], 'active', navItems[i].getAttribute('data-nav') === navFor(route));
    }
    if (langButton) {
      setText(langButton, getLang().toUpperCase());
    }
    for (i = 0; i < i18nNodes.length; i += 1) {
      setText(i18nNodes[i], t(i18nNodes[i].getAttribute('data-i18n')));
    }
    applyFontScale();
    document.title = 'JLPT Dojo · ' + getState().level;
  }

  function render() {
    var route = parseRoute();
    var token = ++renderToken;

    if ((route.name === 'exams' || route.name === 'exam' || route.name === 'drill' || route.name === 'listening') && !route.level) {
      route.level = getState().level;
    }
    if ((route.name === 'exam' || route.name === 'listening') && route.examId) {
      route.examId = String(route.examId).replace(/_/g, '');
    }

    runCleanup();

    if (!app) {
      return;
    }

    clearChildren(app);
    app.appendChild(loadingView());
    updateChrome(route);

    getCatalog(function (catalogError, levels) {
      var view;
      if (token !== renderToken) {
        return;
      }
      if (catalogError) {
        clearChildren(app);
        app.appendChild(errorView(catalogError, render));
        return;
      }

      view = views[route.name] || renderNotFound;

      function finishView(viewError, node) {
        if (token !== renderToken) {
          return;
        }
        if (viewError) {
          clearChildren(app);
          app.appendChild(errorView(viewError, render));
          return;
        }
        clearChildren(app);
        app.appendChild(node || el('div', { 'class': 'state-view', text: t('common.error') }));
        updateChrome(route);
        window.scrollTo(0, 0);
      }

      try {
        view(route, levels, finishView);
      } catch (viewException) {
        finishView(viewException, null);
      }
    });
  }

  function setupChrome() {
    var levelSwitch = document.getElementById('level-switch');
    var langButton = document.getElementById('lang-btn');
    var fontButton = document.getElementById('font-btn');
    var bottomNav = qsa('.bottom-nav')[0];

    if (levelSwitch) {
      bindEvent(levelSwitch, 'click', function (event) {
        var target = closestAttr(eventTarget(event), 'data-level');
        var route;
        if (!target) {
          return;
        }
        patchState({ level: target.getAttribute('data-level') });
        route = parseRoute();
        if (route.level && (route.name === 'drill' || route.name === 'exams' ||
            route.name === 'exam' || route.name === 'listening')) {
          route.level = target.getAttribute('data-level');
          go(routePath(route));
        } else {
          render();
        }
      });
    }

    if (langButton) {
      bindEvent(langButton, 'click', function () {
        var codes = [];
        var current = getLang();
        var position;
        var i;
        for (i = 0; i < LANGUAGES.length; i += 1) {
          codes.push(LANGUAGES[i][0]);
        }
        position = indexOf(codes, current);
        setLang(codes[(position + 1) % codes.length]);
        render();
      });
    }

    if (fontButton) {
      bindEvent(fontButton, 'click', function () {
        var steps = [1, 1.15, 1.3];
        var current = getState().fontScale || 1;
        var next = steps[(indexOf(steps, current) + 1) % steps.length];
        patchState({ fontScale: next });
        applyFontScale();
        if (parseRoute().name === 'settings') {
          render();
        }
      });
    }

    if (bottomNav) {
      bindEvent(bottomNav, 'click', function (event) {
        var target = closestAttr(eventTarget(event), 'data-nav');
        var level = getState().level;
        var targets;
        if (!target) {
          return;
        }
        targets = {
          study: '/',
          exams: '/exams/' + level,
          progress: '/progress',
          settings: '/settings'
        };
        go(targets[target.getAttribute('data-nav')] || '/');
      });
    }

    Legacy.bindEvent(window, 'hashchange', render);
  }

  function init() {
    initLang();
    setupChrome();
    render();
  }

  window.JLPTDojo = {
    version: '2.0.0',
    render: render,
    parseRoute: parseRoute,
    getState: getState,
    groupQuestionsByPassage: groupQuestionsByPassage,
    t: t
  };

  if (document.getElementById('app')) {
    init();
  } else {
    Legacy.bindEvent(window, 'load', init);
  }
}(window, document));
