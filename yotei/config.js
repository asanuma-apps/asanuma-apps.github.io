// The key comes from the Azure site (loaded just before this file); remember it for next time.
(function(){
  var NAME = "DANDORI_CONFIG", STORE = "cfg-" + NAME;
  try {
    var c = window[NAME];
    if (c) localStorage.setItem(STORE, JSON.stringify(c));
    else { var s = localStorage.getItem(STORE); if (s) window[NAME] = JSON.parse(s); }
  } catch (e) {}
  if (!window[NAME]) document.addEventListener("DOMContentLoaded", function(){
    document.body.innerHTML = '<p style="font:16px/1.8 sans-serif;padding:24px">データベースの接続情報を読み込めませんでした。通信を確認して再読み込みしてください。</p>';
  });
})();
