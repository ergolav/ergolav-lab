// Κινήσεις της σελίδας (scroll, κάρτες ερωτήσεων). Από το site του ergolav, χωρίς αλλαγές στη λογική.
(function(){
  document.documentElement.classList.add('js');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Act 1: scrolling from the very top crumples the paper and throws it in the bin
  var scene = document.getElementById('scene'), scrollHint = document.getElementById('scrollHint');
  // The throw plays before the page moves. On screens where the whole bin is visible at the top, the first
  // scroll gestures (wheel, touch, keys) are taken by the scene instead of the page, so nothing moves or shakes;
  // once the paper is in, scrolling goes back to the page. On short screens the throw simply follows the scroll.
  var holdMode = false, p = 0, target = 0, D = 420, anim = 0;
  function setP(v){ scene.style.setProperty('--p', v.toFixed(4)); scrollHint.style.opacity = Math.max(0, 1 - v * 5); }
  function tick(){
    anim = 0;
    p += (target - p) * 0.2;
    if (Math.abs(target - p) < 0.0015) p = target;
    setP(p);
    if (p !== target) anim = requestAnimationFrame(tick);
  }
  function push(dy){ target = Math.min(0.999, Math.max(0, target + dy / D)); if (!anim) anim = requestAnimationFrame(tick); }
  function wants(dy){ return holdMode && window.scrollY <= 1 && ((dy > 0 && target < 0.999) || (dy < 0 && target > 0)); }
  function scrubByScroll(){
    var r = scene.getBoundingClientRect(), vh = window.innerHeight;
    setP(Math.min(0.999, Math.max(0, (vh - r.bottom) / (vh * 0.45))));
  }
  function mode(){
    var r = scene.getBoundingClientRect();
    holdMode = r.bottom + window.scrollY <= window.innerHeight + 10;
    if (!holdMode) scrubByScroll();
  }
  if (!reduce) {
    mode();
    window.addEventListener('resize', mode);
    window.addEventListener('load', mode);
    window.addEventListener('scroll', function(){
      if (!holdMode) scrubByScroll();
      else if (window.scrollY > 1 && target < 0.999) push(D); // page moved some other way (scrollbar, link): finish the throw
    }, {passive:true});
    window.addEventListener('wheel', function(e){
      var dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      if (wants(dy)) { e.preventDefault(); push(dy); }
    }, {passive:false});
    var ty = null;
    window.addEventListener('touchstart', function(e){ ty = e.touches[0].clientY; }, {passive:true});
    window.addEventListener('touchmove', function(e){
      if (ty === null) return;
      var y = e.touches[0].clientY, dy = ty - y; ty = y;
      if (wants(dy)) { e.preventDefault(); push(dy * 1.4); }
    }, {passive:false});
    window.addEventListener('keydown', function(e){
      var k = e.key, dy = (k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) ? 140 : (k === 'ArrowUp' || k === 'PageUp') ? -140 : 0;
      if (dy && wants(dy)) { e.preventDefault(); push(dy); }
    });
  }

  // Act 1: the whole scene tilts a little toward the pointer
  var world = document.getElementById('world');
  if (!reduce) {
    scene.addEventListener('pointermove', function(e){
      var b = scene.getBoundingClientRect();
      var x = (e.clientX - b.left) / b.width - 0.5, y = (e.clientY - b.top) / b.height - 0.5;
      world.style.transform = 'rotateY(' + (x * 12).toFixed(2) + 'deg) rotateX(' + (-y * 9).toFixed(2) + 'deg)';
    });
    scene.addEventListener('pointerleave', function(){ world.style.transform = ''; });
  }

  // Act 2 scroll stage
  var act = document.getElementById('act2'), doc = document.getElementById('doc'),
      phone = document.getElementById('phone'), bubble = document.getElementById('bubble'),
      hint = document.getElementById('hint'),
      rows = [].slice.call(document.querySelectorAll('#rows .row')),
      caps = [].slice.call(document.querySelectorAll('.cap'));
  function cl(x){ return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(x){ return x * x * (3 - 2 * x); }
  function render(p){
    var a = ease(cl(p / 0.28)), s = ease(cl((p - 0.66) / 0.28));
    var ty = (1 - a) * 70 + s * 9;
    var rx = (1 - a) * 62 + 5 * (1 - s) * a, ry = -(1 - a) * 28 - 6 * (1 - s) * a, rz = -(1 - a) * 8 + s * 5;
    var sc = (0.9 + 0.1 * a) * (1 - s * 0.72);
    doc.style.transform = 'translate3d(0,' + ty + 'vh,0) rotateX(' + rx + 'deg) rotateY(' + ry + 'deg) rotateZ(' + rz + 'deg) scale(' + sc + ')';
    doc.style.opacity = (a < 0.02 ? 0 : 1 - cl((s - 0.82) / 0.18));
    phone.style.opacity = s > 0.01 ? 1 : 0;
    phone.style.transform = 'translate3d(0,' + ((1 - s) * 90) + 'vh,0) rotateX(' + ((1 - s) * 35) + 'deg) rotateY(' + (-(1 - s) * 22) + 'deg)';
    var b = cl((s - 0.8) / 0.2);
    bubble.style.opacity = b; bubble.style.transform = 'scale(' + (0.8 + 0.2 * b) + ')';
    rows.forEach(function(r, i){ r.classList.toggle('on', p > 0.2 + i * 0.055); });
    caps.forEach(function(c){
      var f = +c.dataset.from, t = +c.dataset.to;
      var o = Math.min(cl((p - f) / 0.05 + (f === 0 ? 1 : 0)), cl((t - p) / 0.05));
      c.style.opacity = o; c.style.transform = 'translateY(' + ((1 - o) * 10) + 'px)';
    });
    hint.style.opacity = p > 0.9 ? 0 : 1;
  }
  var ticking = false;
  function onScroll(){
    if (ticking) return; ticking = true;
    requestAnimationFrame(function(){
      ticking = false;
      var r = act.getBoundingClientRect(), span = r.height - window.innerHeight;
      render(span > 0 ? cl(-r.top / span) : 0);
    });
  }
  if (reduce) { render(0.6); }
  else { window.addEventListener('scroll', onScroll, {passive:true}); window.addEventListener('resize', onScroll); onScroll(); }

  // Steps tilt in
  var steps = [].slice.call(document.querySelectorAll('.moment'));
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function(es){
      es.forEach(function(e){ if (e.isIntersecting) { e.target.classList.remove('tilt'); io.unobserve(e.target); } });
    }, {threshold: 0.25});
    steps.forEach(function(s, i){ s.style.transitionDelay = ((i % 3) * 0.12) + 's'; io.observe(s); });
  } else { steps.forEach(function(s){ s.classList.remove('tilt'); }); }

  // How it works: scrolling flips the cards of the deck over one by one
  var how = document.getElementById('how'), deck = document.getElementById('deck');
  var cards = [].slice.call(deck.querySelectorAll('.card')),
      dots = [].slice.call(document.querySelectorAll('#howDots li'));
  var updHow = function(){
    var r = how.getBoundingClientRect(), range = how.offsetHeight - window.innerHeight;
    var p = range > 0 ? Math.min(1, Math.max(0, -r.top / range)) : 0;
    var s = Math.min(2, p * 2.5);
    cards.forEach(function(c, i){
      var f = i < 2 ? Math.min(1, Math.max(0, s - i)) : 0;
      var k = Math.max(0, i - s);
      c.style.transform = 'translate3d(0,' + (k * 18 - f * 30).toFixed(1) + 'px,' + (-k * 60 + f * 40).toFixed(1) + 'px) rotateX(' + (f * 150).toFixed(1) + 'deg)';
      c.style.opacity = (1 - Math.min(1, Math.max(0, (f - 0.5) / 0.35))).toFixed(3);
    });
    var a = Math.min(2, Math.floor(s + 0.5));
    dots.forEach(function(d, i){ d.classList.toggle('on', i === a); d.classList.toggle('done', i < a); });
  };
  if (reduce) { how.classList.add('flat'); deck.classList.add('flat'); }
  else {
    var th = false;
    window.addEventListener('scroll', function(){ if (th) return; th = true; requestAnimationFrame(function(){ th = false; updHow(); }); }, {passive:true});
    window.addEventListener('resize', updHow); updHow();
  }

  // FAQ: each row turns over to show its answer; the row grows to fit whichever side is showing
  var qcards = [].slice.call(document.querySelectorAll('.qcard'));
  qcards.forEach(function(c){
    var inner = c.querySelector('.qinner'), front = c.querySelector('.qfront'), back = c.querySelector('.qback'), backBtn = back.querySelector('button');
    c.size = function(){ inner.style.height = (c.classList.contains('open') ? back : front).offsetHeight + 'px'; };
    function set(open, focus){
      c.classList.toggle('open', open);
      front.setAttribute('aria-expanded', open ? 'true' : 'false');
      back.setAttribute('aria-hidden', open ? 'false' : 'true');
      front.tabIndex = open ? -1 : 0; backBtn.tabIndex = open ? 0 : -1;
      c.size();
      if (focus) (open ? backBtn : front).focus({preventScroll:true});
    }
    c.setOpen = set;
    front.addEventListener('click', function(){
      qcards.forEach(function(o){ if (o !== c && o.classList.contains('open')) o.setOpen(false, false); });
      set(true, true);
    });
    back.addEventListener('click', function(){ set(false, true); });
    c.size();
  });
  function sizeAll(){ qcards.forEach(function(c){ c.size(); }); }
  window.addEventListener('resize', sizeAll);
  window.addEventListener('load', sizeAll);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(sizeAll);

  // Closing call: the 3D wordmark rocks on its own; scrolling through the section leans it back
  (function(){
    var stage = document.getElementById('toolStage'), word = document.getElementById('lgWord');
    if (word) {
      var front = word.querySelector('.ly-front');
      for (var i = 14; i >= 1; i--) {
        var c = front.cloneNode(true);
        c.className = 'ly ly-back';
        c.style.setProperty('--i', i);
        word.insertBefore(c, front);
      }
    }
    if (!stage || reduce) return;
    var ticking = false;
    function upd(){
      ticking = false;
      var r = stage.getBoundingClientRect(), vh = window.innerHeight;
      var p = (vh - r.top) / (vh + r.height);
      stage.style.setProperty('--tp', (p < 0 ? 0 : p > 1 ? 1 : p).toFixed(3));
    }
    window.addEventListener('scroll', function(){ if (!ticking) { ticking = true; requestAnimationFrame(upd); } }, {passive:true});
    window.addEventListener('resize', upd); upd();
  })();

})();
