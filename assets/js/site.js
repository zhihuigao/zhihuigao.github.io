/*
 * Site behaviour for zhihuigao.github.io
 *
 * Replaces the per-entry inline onclick handlers that used to be pasted into
 * every publication in the Markdown. Each entry now only needs:
 *
 *   <button class="bib-toggle" data-bib="bibtex-key">BibTeX</button>
 *   <div class="bib" id="bibtex-key"><pre>...</pre></div>
 *
 * Vanilla JS with delegated events, so it works regardless of script order
 * and keeps working for entries added later.
 */
(function () {
  "use strict";

  function setup() {
    var toggles = document.querySelectorAll(".bib-toggle");

    Array.prototype.forEach.call(toggles, function (btn) {
      btn.setAttribute("aria-expanded", "false");
      if (btn.getAttribute("data-bib")) {
        btn.setAttribute("aria-controls", btn.getAttribute("data-bib"));
      }
    });

    // A "copy" affordance on each BibTeX block.
    if (navigator.clipboard) {
      Array.prototype.forEach.call(document.querySelectorAll(".bib"), addCopyButton);
    }

    Array.prototype.forEach.call(document.querySelectorAll(".video-carousel"), setupCarousel);
  }

  /*
   * Video carousel ("Research Highlights" on the home page)
   *
   *   <div class="video-carousel">
   *     <div class="video-carousel__viewport">
   *       <div class="video-carousel__track">
   *         <div class="video-carousel__slide"><video src="..." muted loop playsinline controls></video></div>
   *         <div class="video-carousel__slide"><iframe data-src="https://www.youtube.com/embed/ID?enablejsapi=1"></iframe></div>
   *       </div>
   *     </div>
   *   </div>
   *
   * Native scroll-snap does the swiping; this adds arrows + dots and makes sure
   * only the slide in view plays: it starts (muted) once the carousel is on
   * screen, and the previous slide is paused whenever the slide changes.
   * YouTube iframes keep their URL in data-src and only load when first shown.
   */
  var ARROW_PATHS = {
    prev: "M15 18l-6-6 6-6",
    next: "M9 6l6 6-6 6"
  };

  function setupCarousel(root) {
    var viewport = root.querySelector(".video-carousel__viewport");
    var track = root.querySelector(".video-carousel__track");
    if (!viewport || !track) return;

    var slides = Array.prototype.slice.call(track.querySelectorAll(".video-carousel__slide"));
    if (!slides.length) return;

    var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var current = -1;
    var started = false;
    var dots = [];
    var settleTimer;

    slides.forEach(function (slide, i) {
      slide.setAttribute("role", "group");
      slide.setAttribute("aria-roledescription", "slide");
      slide.setAttribute("aria-label", (i + 1) + " of " + slides.length);
    });

    if (slides.length > 1) {
      viewport.appendChild(navButton("prev", "Previous video", -1));
      viewport.appendChild(navButton("next", "Next video", 1));

      var dotsWrap = document.createElement("div");
      dotsWrap.className = "video-carousel__dots";
      slides.forEach(function (slide, i) {
        var dot = document.createElement("button");
        dot.type = "button";
        dot.className = "video-carousel__dot";
        dot.setAttribute("aria-label", "Show video " + (i + 1));
        dot.addEventListener("click", function () {
          goTo(i);
        });
        dotsWrap.appendChild(dot);
        dots.push(dot);
      });
      root.appendChild(dotsWrap);
    }

    function navButton(dir, label, step) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "video-carousel__nav video-carousel__nav--" + dir;
      btn.setAttribute("aria-label", label);
      btn.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
        ARROW_PATHS[dir] + '"/></svg>';
      btn.addEventListener("click", function () {
        goTo(indexFromScroll() + step);
      });
      return btn;
    }

    function indexFromScroll() {
      var width = track.clientWidth || 1;
      var i = Math.round(track.scrollLeft / width);
      return Math.max(0, Math.min(slides.length - 1, i));
    }

    // Wraps around at both ends.
    function goTo(i) {
      i = (i + slides.length) % slides.length;
      track.scrollTo({ left: i * track.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
    }

    function markDots(i) {
      dots.forEach(function (dot, j) {
        dot.classList.toggle("is-active", j === i);
        if (j === i) {
          dot.setAttribute("aria-current", "true");
        } else {
          dot.removeAttribute("aria-current");
        }
      });
    }

    function activate(i) {
      markDots(i);
      if (i === current) return;
      if (current >= 0) stop(slides[current]);
      current = i;
      if (started) play(slides[i]);
    }

    track.addEventListener("scroll", function () {
      markDots(indexFromScroll());
      // Switch playback once the swipe / smooth scroll has settled.
      clearTimeout(settleTimer);
      settleTimer = setTimeout(function () {
        activate(indexFromScroll());
      }, 150);
    }, { passive: true });

    activate(indexFromScroll());

    // Autoplay the current slide as soon as the carousel is on screen
    // (immediately on page load when it is already visible).
    function start() {
      if (started) return;
      started = true;
      play(slides[current]);
    }

    if ("IntersectionObserver" in window) {
      var observer = new IntersectionObserver(function (entries) {
        for (var k = 0; k < entries.length; k++) {
          if (entries[k].isIntersecting) {
            observer.disconnect();
            start();
            return;
          }
        }
      }, { threshold: 0.25 });
      observer.observe(viewport);
    } else {
      start();
    }
  }

  function play(slide) {
    var video = slide.querySelector("video");
    if (video) {
      var attempt = video.play();
      if (attempt && attempt.catch) {
        // Browsers only allow autoplay without sound; retry muted.
        attempt.catch(function () {
          video.muted = true;
          var retry = video.play();
          if (retry && retry.catch) retry.catch(function () {});
        });
      }
      return;
    }

    var frame = slide.querySelector("iframe[data-src]");
    if (!frame) return;

    if (!frame.getAttribute("src")) {
      var url = frame.getAttribute("data-src");
      frame.src = url + (url.indexOf("?") === -1 ? "?" : "&") + "autoplay=1&mute=1";
    } else {
      youtubeCommand(frame, "playVideo");
    }
  }

  function stop(slide) {
    var video = slide.querySelector("video");
    if (video) {
      video.pause();
      return;
    }

    var frame = slide.querySelector("iframe[data-src]");
    if (frame && frame.getAttribute("src")) {
      youtubeCommand(frame, "pauseVideo");
    }
  }

  // Needs enablejsapi=1 in the embed URL.
  function youtubeCommand(frame, func) {
    if (!frame.contentWindow) return;
    var origin;
    try {
      origin = new URL(frame.src).origin;
    } catch (e) {
      origin = "*";
    }
    frame.contentWindow.postMessage(JSON.stringify({ event: "command", func: func, args: [] }), origin);
  }

  function addCopyButton(panel) {
    var pre = panel.querySelector("pre");
    if (!pre || panel.querySelector(".bib-copy")) return;

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bib-copy";
    btn.textContent = "Copy";
    btn.addEventListener("click", function () {
      navigator.clipboard.writeText(pre.textContent.trim()).then(function () {
        btn.textContent = "Copied";
        setTimeout(function () {
          btn.textContent = "Copy";
        }, 1500);
      });
    });

    panel.appendChild(btn);
  }

  document.addEventListener("click", function (event) {
    var btn = event.target.closest && event.target.closest(".bib-toggle");
    if (!btn) return;

    event.preventDefault();

    var panel = document.getElementById(btn.getAttribute("data-bib"));
    if (!panel) return;

    var isOpen = panel.classList.toggle("is-open");
    btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setup);
  } else {
    setup();
  }
})();
