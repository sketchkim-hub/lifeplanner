/* 비전 영상 탭의 고정 영상 목록.
   유튜브 데이터 API 키나 재생목록 없이, 여기 적힌 영상만 보여 줍니다.
   브라우저 스크립트와 Node 테스트가 같은 목록·렌더 함수를 씁니다.
   제목·채널 문구는 화면에 넣을 때 이스케이프합니다.
*/
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.BibleStoryVideos = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  const EMBED_ALLOW = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
  const COPYRIGHT_NOTE = "영상의 저작권은 각 채널에 있으며, 유튜브 임베드로만 제공합니다.";
  const INTRO = "네비게이토와 도슨 트로트맨의 제자훈련, 세계비전을 다룬 영상을 모았어요. 추천 영상부터 이어서 보시면 됩니다.";

  const SECTIONS = [
    { id: "featured", heading: "추천 · 도슨 트로트맨" },
    { id: "navigators", heading: "네비게이토 비전·훈련" },
    { id: "world", heading: "세계비전 훈련" }
  ];

  const VIDEOS = [
    { id: "VQ_dVYTjLb0", title: "Born to Reproduce - Early History of The Navigators", channel: "The Navigators", category: "featured", lang: "en", duration: "5:15", koreanAudio: true },
    { id: "cqW_TjjddFU", title: "한 영혼 살리는 비전 / 도슨 트로트맨", channel: "lnck", category: "featured", lang: "ko", duration: "4:59" },
    { id: "AzQXZ4YOzRU", title: "Born to Reproduce | Dawson Trotman", channel: "The Navigators", category: "featured", lang: "en", duration: "48:22", koreanAudio: true },
    { id: "-NyCzlF2nY0", title: "The Need of the Hour | Dawson Trotman", channel: "The Navigators", category: "featured", lang: "en", duration: "53:53", koreanAudio: true },
    { id: "u59vUOR74UI", title: "The Wheel Illustration", channel: "The Navigators", category: "navigators", lang: "en", duration: "2:43" },
    { id: "gPvpEnHHeEA", title: "The Bridge to Life Illustration", channel: "The Navigators", category: "navigators", lang: "en", duration: "2:55" },
    { id: "2m10fUWF-B8", title: "The Prayer Hand Illustration", channel: "The Navigators", category: "navigators", lang: "en", duration: "3:06" },
    { id: "3B3GXMi4wZw", title: "The Word Hand Illustration", channel: "The Navigators", category: "navigators", lang: "en", duration: "3:26" },
    { id: "LBkmZ8JXp10", title: "Casting the Vision of Discipleship | Harvest Episode 01", channel: "The Navigators", category: "navigators", lang: "en", duration: "7:37", koreanAudio: true },
    { id: "Nt2UheYv02o", title: "2:7 Series - A Proven Tool for Making Disciples", channel: "NavPress", category: "navigators", lang: "en", duration: "4:34" },
    { id: "jSXkTFkLP2c", title: "Navigators | World Missions", channel: "The Navigators", category: "world", lang: "en", duration: "2:05" },
    { id: "igSmmd01z4g", title: "To the Ends of the Earth (The Archer Illustration) | Harvest Episode 02", channel: "The Navigators", category: "world", lang: "en", duration: "5:45" },
    { id: "uMJdMT7aD0Y", title: "네비게이토 242구절 - 8. 세계비전", channel: "knowdobeㅡ말씀과 기도", category: "world", lang: "ko", duration: "6:01" },
    { id: "1BDXGVNS6W0", title: "역사가 증명합니다! 선교하시는 하나님을!", channel: "퍼스펙티브스 PERSPECTIVES", category: "world", lang: "ko", duration: "1:35" },
    { id: "SOmmws_Lj7s", title: "선교를 향한 하나님의 시대적 부르심 | KMS 카이로스선교학교", channel: "Kairos TV", category: "world", lang: "ko", duration: "3:09" }
  ];

  function isValidId(id) {
    return typeof id === "string" && VIDEO_ID_RE.test(id);
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (m) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m];
    });
  }

  function escapeAttr(s) {
    return escapeHtml(s);
  }

  function thumbnailUrl(id) {
    if (!isValidId(id)) return "";
    return "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
  }

  function embedUrl(id, autoplay) {
    if (!isValidId(id)) return "";
    return "https://www.youtube-nocookie.com/embed/" + id + (autoplay ? "?autoplay=1" : "");
  }

  function watchUrl(id) {
    if (!isValidId(id)) return "";
    return "https://www.youtube.com/watch?v=" + id;
  }

  function videos() {
    return VIDEOS.filter(function (v) { return isValidId(v.id); }).map(function (v) {
      return {
        id: v.id,
        title: v.title,
        channel: v.channel,
        category: v.category,
        lang: v.lang,
        duration: v.duration,
        koreanAudio: !!v.koreanAudio
      };
    });
  }

  function grouped() {
    const list = videos();
    return SECTIONS.map(function (section) {
      return {
        id: section.id,
        heading: section.heading,
        videos: list.filter(function (v) { return v.category === section.id; })
      };
    });
  }

  function langBadges(video) {
    const badges = [];
    if (video.lang === "en") badges.push("영어");
    if (video.koreanAudio) badges.push("한국어 오디오 트랙");
    return badges;
  }

  function renderBadges(video, esc) {
    const badges = langBadges(video);
    if (!badges.length) return "";
    return `<div class="shorts-badges">${badges.map(function (b) {
      return `<span class="shorts-badge">${esc(b)}</span>`;
    }).join("")}</div>`;
  }

  function renderCard(video, helpers) {
    const esc = (helpers && helpers.escapeHtml) || escapeHtml;
    const attr = (helpers && helpers.escapeAttr) || escapeAttr;
    if (!video || !isValidId(video.id)) return "";
    const id = video.id;
    const title = video.title || "";
    const channel = video.channel || "";
    const duration = video.duration || "";
    const thumb = thumbnailUrl(id);
    const watch = watchUrl(id);
    return `<article class="shorts-card" data-shorts-id="${attr(id)}">
      <div class="shorts-embed" data-shorts-embed="${attr(id)}">
        <button type="button" class="shorts-play" data-shorts-play="${attr(id)}" aria-label="${attr(title)} 재생">
          <img src="${attr(thumb)}" alt="" width="480" height="360" loading="lazy" decoding="async">
          <span class="shorts-play-icon" aria-hidden="true"></span>
          ${duration ? `<span class="shorts-duration">${esc(duration)}</span>` : ""}
        </button>
      </div>
      <div class="shorts-body">
        <div class="shorts-title">${esc(title)}</div>
        <div class="shorts-meta">
          <span class="shorts-channel">${esc(channel)}</span>
          ${duration ? `<span class="shorts-duration-text">${esc(duration)}</span>` : ""}
        </div>
        ${renderBadges(video, esc)}
        <a class="shorts-yt" href="${attr(watch)}" target="_blank" rel="noopener noreferrer">YouTube에서 보기</a>
      </div>
    </article>`;
  }

  function renderFeed(helpers) {
    const esc = (helpers && helpers.escapeHtml) || escapeHtml;
    const groups = grouped();
    if (!groups.some(function (g) { return g.videos.length; })) {
      return `<div class="empty">아직 등록된 영상이 없어요.</div>`;
    }
    return groups.map(function (group) {
      if (!group.videos.length) return "";
      return `<section class="shorts-section" data-shorts-section="${esc(group.id)}">
        <h3 class="shorts-heading">${esc(group.heading)}</h3>
        <div class="shorts-grid">
          ${group.videos.map(function (v) { return renderCard(v, helpers); }).join("")}
        </div>
      </section>`;
    }).join("");
  }

  function playerHtml(video, helpers) {
    const esc = (helpers && helpers.escapeHtml) || escapeHtml;
    const attr = (helpers && helpers.escapeAttr) || escapeAttr;
    if (!video || !isValidId(video.id)) return "";
    const src = embedUrl(video.id, true);
    return `<iframe src="${attr(src)}" title="${attr(video.title || "")}" loading="lazy"
            allow="${EMBED_ALLOW}" allowfullscreen></iframe>`;
  }

  function findVideo(id) {
    if (!isValidId(id)) return null;
    const list = videos();
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  return {
    VIDEO_ID_RE: VIDEO_ID_RE,
    EMBED_ALLOW: EMBED_ALLOW,
    COPYRIGHT_NOTE: COPYRIGHT_NOTE,
    INTRO: INTRO,
    SECTIONS: SECTIONS,
    isValidId: isValidId,
    escapeHtml: escapeHtml,
    escapeAttr: escapeAttr,
    thumbnailUrl: thumbnailUrl,
    embedUrl: embedUrl,
    watchUrl: watchUrl,
    videos: videos,
    grouped: grouped,
    langBadges: langBadges,
    renderCard: renderCard,
    renderFeed: renderFeed,
    playerHtml: playerHtml,
    findVideo: findVideo
  };
});
