/* ==========================================================================
   科技城存档 · 统一动效系统  motion.js  v1.0
   —— 星空纵深画布 / 英雄区编排 / 滚动视差 / 卡片 3D 追光 / 磁吸按钮 / 智能导航
   全站共用，接入方式：<link rel="stylesheet" href="assets/motion.css">
                      <script src="assets/motion.js" defer></script>
   ========================================================================== */
(function () {
    'use strict';

    var mq = window.matchMedia ? window.matchMedia.bind(window) : null;
    /* 尊重"减少动态效果"系统偏好：直接退出，页面保持原有静态表现 */
    if (mq && mq('(prefers-reduced-motion: reduce)').matches) return;

    var root = document.documentElement;
    root.classList.add('tc-motion');

    var finePointer = !mq || mq('(hover: hover) and (pointer: fine)').matches;

    /* ---------- 小工具 ---------- */
    function each(list, fn) { Array.prototype.forEach.call(list || [], fn); }
    function $(sel, ctx) { return (ctx || document).querySelector(sel); }
    function $$(sel, ctx) { return (ctx || document).querySelectorAll(sel); }

    /* 指针与滚动的平滑状态（单一 rAF 循环驱动，避免多处监听打架） */
    var pointer = { tx: 0, ty: 0, x: 0, y: 0 };
    if (finePointer) {
        window.addEventListener('mousemove', function (e) {
            pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
            pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
        }, { passive: true });
    }

    /* ======================================================================
       1. 标题逐字拆分（英雄区 / 子页页面头）
       ====================================================================== */
    /* 按"字素簇"拆分：避免把 emoji、变体选择符、ZWJ 序列、肤色修饰符切碎 */
    function isModifier(ch) {
        var c = ch.codePointAt(0);
        return (c >= 0x0300 && c <= 0x036F) ||   /* 组合附加符号 */
               (c >= 0xFE00 && c <= 0xFE0F) ||   /* 变体选择符 */
               c === 0x200D ||                   /* ZWJ */
               (c >= 0x1F3FB && c <= 0x1F3FF);   /* 肤色修饰符 */
    }
    function graphemes(str) {
        var arr = Array.from(str), out = [], g = '';
        for (var i = 0; i < arr.length; i++) {
            var ch = arr[i];
            if (g && (isModifier(ch) || g.charAt(g.length - 1) === '\u200D')) { g += ch; continue; }
            if (g) out.push(g);
            g = ch;
        }
        if (g) out.push(g);
        return out;
    }

    function splitText(el) {
        if (!el || el.dataset.mSplit) return;
        el.dataset.mSplit = '1';
        el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
        var idx = 0;

        function walk(parent) {
            var nodes = Array.prototype.slice.call(parent.childNodes);
            nodes.forEach(function (node) {
                if (node.nodeType === 3) {                     // 文本节点
                    var frag = document.createDocumentFragment();
                    graphemes(node.nodeValue).forEach(function (ch) {
                        if (ch === ' ') { frag.appendChild(document.createTextNode(' ')); return; }
                        var s = document.createElement('span');
                        s.className = 'm-char';
                        s.setAttribute('aria-hidden', 'true');
                        s.style.setProperty('--i', idx++);
                        s.textContent = ch;
                        frag.appendChild(s);
                    });
                    parent.replaceChild(frag, node);
                } else if (node.nodeType === 1 && node.tagName !== 'BR') {
                    /* 渐变文字（background-clip:text）不能拆成子 span，否则会消失：
                       整个元素当作一个"字"来参与动画 */
                    var cs = window.getComputedStyle(node);
                    if (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') {
                        node.classList.add('m-char');
                        node.setAttribute('aria-hidden', 'true');
                        node.style.setProperty('--i', idx++);
                        return;
                    }
                    walk(node);                               // 递归处理 <span> 等内层元素
                }
            });
        }
        walk(el);
    }

    /* ======================================================================
       2. 星空纵深画布：三层视差 + 闪烁 + 流星
       ====================================================================== */
    var space = null;

    function initSpace() {
        var host = document.getElementById('starfield');
        if (!host) return;
        host.innerHTML = '';                             // 接管原有 DOM 星星
        var canvas = document.createElement('canvas');
        canvas.className = 'm-space-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        host.appendChild(canvas);
        var ctx = canvas.getContext('2d');
        if (!ctx) return;

        var W = 0, H = 0, dpr = 1;
        var layers = [
            { depth: 0.10, count: 120, min: 0.35, max: 1.0, a0: 0.22, a1: 0.55 },  /* 远景 */
            { depth: 0.34, count: 72,  min: 0.7,  max: 1.5, a0: 0.32, a1: 0.8 },   /* 中景 */
            { depth: 0.78, count: 26,  min: 1.3,  max: 2.3, a0: 0.55, a1: 1.0 }    /* 近景 */
        ];
        var stars = [];
        layers.forEach(function (L, li) {
            for (var i = 0; i < L.count; i++) {
                var tint = '255,255,255';
                var roll = Math.random();
                if (roll < 0.16) tint = '196,181,253';
                else if (roll < 0.26) tint = '125,211,252';
                stars.push({
                    x: Math.random(), y: Math.random(),
                    r: L.min + Math.random() * (L.max - L.min),
                    a: L.a0 + Math.random() * (L.a1 - L.a0),
                    tw: 0.35 + Math.random() * 1.5,
                    ph: Math.random() * Math.PI * 2,
                    depth: L.depth,
                    sparkle: li === 2 && i % 4 === 0,
                    tint: tint
                });
            }
        });

        var meteors = [];
        var nextMeteor = 2600 + Math.random() * 4200;

        function resize() {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            W = host.clientWidth;
            H = host.clientHeight;
            canvas.width = Math.max(1, Math.round(W * dpr));
            canvas.height = Math.max(1, Math.round(H * dpr));
        }
        resize();
        window.addEventListener('resize', resize);

        var visible = true;
        if ('IntersectionObserver' in window) {
            new IntersectionObserver(function (entries) {
                visible = entries[0].isIntersecting;
            }, { threshold: 0 }).observe(host);
        }

        function spawnMeteor() {
            var ang = (16 + Math.random() * 16) * Math.PI / 180;
            meteors.push({
                x: W * (0.08 + Math.random() * 0.7),
                y: H * (0.02 + Math.random() * 0.3),
                vx: Math.cos(ang) * (9 + Math.random() * 5),
                vy: Math.sin(ang) * (9 + Math.random() * 5),
                len: 95 + Math.random() * 90,
                life: 0,
                max: 52 + Math.random() * 26
            });
        }

        function draw(now) {
            if (!visible || !W || !H) return;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, W, H);
            var t = now * 0.001;
            var sy = space ? space.scrollY : 0;

            for (var i = 0; i < stars.length; i++) {
                var s = stars[i];
                var ox = pointer.x * s.depth * 48;
                var oy = sy * s.depth * 0.45 + pointer.y * s.depth * 36;
                var x = (s.x * W + ox) % W; if (x < 0) x += W;
                var y = (s.y * H + oy) % H; if (y < 0) y += H;
                var a = s.a * (0.52 + 0.48 * Math.sin(t * s.tw + s.ph));
                if (a <= 0.01) continue;
                ctx.fillStyle = 'rgba(' + s.tint + ',' + a.toFixed(3) + ')';
                if (s.sparkle) {
                    var L = s.r * 3.6;
                    ctx.strokeStyle = 'rgba(' + s.tint + ',' + (a * 0.85).toFixed(3) + ')';
                    ctx.lineWidth = Math.max(0.6, s.r * 0.45);
                    ctx.beginPath();
                    ctx.moveTo(x - L, y); ctx.lineTo(x + L, y);
                    ctx.moveTo(x, y - L); ctx.lineTo(x, y + L);
                    ctx.stroke();
                }
                ctx.beginPath();
                ctx.arc(x, y, s.r, 0, 6.2832);
                ctx.fill();
            }

            /* 流星 */
            if (now > nextMeteor) {
                spawnMeteor();
                nextMeteor = now + 5200 + Math.random() * 7000;
            }
            for (var m = meteors.length - 1; m >= 0; m--) {
                var mt = meteors[m];
                mt.x += mt.vx; mt.y += mt.vy; mt.life++;
                var k = 1 - mt.life / mt.max;
                if (k <= 0) { meteors.splice(m, 1); continue; }
                var len = mt.len;
                var sp = Math.sqrt(mt.vx * mt.vx + mt.vy * mt.vy);
                var tx = mt.x - mt.vx / sp * len;
                var ty = mt.y - mt.vy / sp * len;
                var grad = ctx.createLinearGradient(mt.x, mt.y, tx, ty);
                grad.addColorStop(0, 'rgba(255,255,255,' + (0.9 * k).toFixed(3) + ')');
                grad.addColorStop(0.35, 'rgba(196,181,253,' + (0.45 * k).toFixed(3) + ')');
                grad.addColorStop(1, 'rgba(167,139,250,0)');
                ctx.strokeStyle = grad;
                ctx.lineWidth = 1.6;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(mt.x, mt.y);
                ctx.lineTo(tx, ty);
                ctx.stroke();
                ctx.fillStyle = 'rgba(255,255,255,' + (0.95 * k).toFixed(3) + ')';
                ctx.beginPath();
                ctx.arc(mt.x, mt.y, 1.6, 0, 6.2832);
                ctx.fill();
            }
        }

        space = { draw: draw, scrollY: 0 };
    }

    /* ======================================================================
       3. 滚动入场：方向变体 + 自动错峰
       ====================================================================== */
    var revealObserver = null;

    function registerReveal(el) {
        if (!el || el.dataset.mRev) return;
        el.dataset.mRev = '1';

        var delay = 0;
        if (el.classList.contains('reveal-delay-1')) delay = 90;
        else if (el.classList.contains('reveal-delay-2')) delay = 180;
        else if (el.classList.contains('reveal-delay-3')) delay = 270;
        else if (el.parentElement) {
            var sibs = Array.prototype.filter.call(el.parentElement.children, function (c) {
                return c.classList.contains('reveal') || c.classList.contains('m-reveal');
            });
            delay = Math.min(Math.max(0, sibs.indexOf(el)), 6) * 70;
        }
        el.style.setProperty('--m-delay', delay + 'ms');

        if (el.classList.contains('timeline-item')) el.classList.add('m-from-left');

        if (revealObserver) revealObserver.observe(el);
        else el.classList.add('visible');
    }

    function initReveal() {
        if ('IntersectionObserver' in window) {
            revealObserver = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('visible');
                        revealObserver.unobserve(entry.target);
                    }
                });
            }, { threshold: 0.06, rootMargin: '0px 0px -5% 0px' });
        }

        /* 自动纳管常见卡片（本身已有 .reveal 的不重复处理） */
        var AUTO = '.scenario-card, .timeline-item, .announce-card, .pan-card, .tut-step, ' +
                   '.fix-card, .fix-log-item, .code-item, .footer-col, .hud-stat';

        function scan(scope) {
            var nodes = scope && scope.querySelectorAll ? scope.querySelectorAll(AUTO) : [];
            each(nodes, function (el) {
                if (el.classList.contains('reveal') || el.classList.contains('m-reveal')) return;
                /* 父级已是 reveal 的不再叠加，避免嵌套延迟 */
                if (el.parentElement && el.parentElement.closest('.reveal, .m-reveal')) return;
                el.classList.add('m-reveal');
            });
            var targets = scope && scope.querySelectorAll
                ? scope.querySelectorAll('.reveal, .m-reveal')
                : [];
            each(targets, registerReveal);
        }
        scan(document);

        /* 动态渲染的列表（公告列表 / 修复列表 / 网盘列表等）也要接上 */
        if ('MutationObserver' in window) {
            var mo = new MutationObserver(function (records) {
                records.forEach(function (rec) {
                    each(rec.addedNodes, function (n) {
                        if (n.nodeType !== 1) return;
                        scan(n);
                        if (n.matches && n.matches('.reveal, .m-reveal')) registerReveal(n);
                    });
                });
            });
            mo.observe(document.body, { childList: true, subtree: true });
        }
    }

    /* ======================================================================
       4. 英雄区：去掉旧 reveal（改用编排动画）+ 轨道光点 + 滚动提示
       ====================================================================== */
    function initHero() {
        var hero = $('.hero');
        if (hero) {
            each($$('.reveal', hero), function (el) {
                el.classList.remove('reveal', 'reveal-delay-1', 'reveal-delay-2', 'reveal-delay-3');
            });
            splitText($('h1', hero));
            each($$('.hero-tags .tag', hero), function (tag, i) {
                tag.style.setProperty('--i', i);
            });
            /* 轨道光点：沿行星环运行 */
            var svg = $('.hero-art svg', hero);
            if (svg) {
                var NS = 'http://www.w3.org/2000/svg';
                var g = document.createElementNS(NS, 'g');
                g.setAttribute('transform', 'rotate(-10 720 590)');
                var path = 'M 440 590 A 280 77 0 1 0 1000 590 A 280 77 0 1 0 440 590';
                [
                    { r: 4.6, dur: '18s', begin: '0s', fill: '#EDE9FE' },
                    { r: 3.2, dur: '27s', begin: '-11s', fill: '#7DD3FC' }
                ].forEach(function (o) {
                    var c = document.createElementNS(NS, 'circle');
                    c.setAttribute('r', o.r);
                    c.setAttribute('fill', o.fill);
                    c.setAttribute('class', 'm-orbit-dot');
                    var am = document.createElementNS(NS, 'animateMotion');
                    am.setAttribute('dur', o.dur);
                    am.setAttribute('begin', o.begin);
                    am.setAttribute('repeatCount', 'indefinite');
                    am.setAttribute('path', path);
                    c.appendChild(am);
                    g.appendChild(c);
                });
                svg.appendChild(g);
            }
            /* 滚动提示 */
            var cue = document.createElement('div');
            cue.className = 'm-scroll-cue';
            cue.setAttribute('aria-hidden', 'true');
            cue.innerHTML = '<span class="m-mouse"></span><span>SCROLL</span>';
            hero.appendChild(cue);
        }

        /* 子页页面头 */
        var ph = $('.page-hero');
        if (ph) {
            each($$('.reveal', ph), function (el) { el.classList.remove('reveal'); });
            splitText($('h1', ph));
            var deco = document.createElement('div');
            deco.className = 'm-orbit-deco';
            deco.setAttribute('aria-hidden', 'true');
            deco.innerHTML =
                '<div class="m-orbit-plane">' +
                '<div class="m-ring"><span></span></div>' +
                '<div class="m-ring r2"><span></span></div>' +
                '<div class="m-ring r3"><span></span></div>' +
                '</div>';
            ph.appendChild(deco);
        }

        /* 公告详情页：标题由脚本异步填充，等内容到位再拆字 */
        var detailTitle = document.getElementById('detail-title') || $('.detail-head h1');
        if (detailTitle) {
            if (detailTitle.textContent.trim()) splitText(detailTitle);
            else if ('MutationObserver' in window) {
                var dmo = new MutationObserver(function (records, ob) {
                    if (detailTitle.textContent.trim()) {
                        splitText(detailTitle);
                        ob.disconnect();
                    }
                });
                dmo.observe(detailTitle, { childList: true, characterData: true, subtree: true });
            }
        }

        /* 维护页标题 */
        splitText($('.maintenance-card h1'));
    }

    /* ======================================================================
       5. 卡片 3D 倾斜 + 光标追光
       ====================================================================== */
    function initTilt() {
        if (!finePointer) return;
        var SEL = '.scenario-card, .timeline-card, .announce-card, .pan-card, .tut-step, ' +
                  '.fix-card, .code-item, .preview-panel, .tools-panel, .sponsor-card, ' +
                  '.gallery-panel, .maintenance-card';

        function bind(el) {
            if (!el || el.dataset.mTilt) return;
            el.dataset.mTilt = '1';
            el.classList.add('m-tilt');
            var glow = document.createElement('span');
            glow.className = 'm-glow';
            glow.setAttribute('aria-hidden', 'true');
            el.insertBefore(glow, el.firstChild);

            el.addEventListener('mousemove', function (e) {
                var r = el.getBoundingClientRect();
                if (!r.width || !r.height) return;
                var px = (e.clientX - r.left) / r.width;
                var py = (e.clientY - r.top) / r.height;
                var rx = (0.5 - py) * 9;
                var ry = (px - 0.5) * 11;
                el.classList.add('is-tilting');
                el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
                el.style.setProperty('--my', (py * 100).toFixed(1) + '%');
                el.style.transform = 'perspective(900px) rotateX(' + rx.toFixed(2) +
                    'deg) rotateY(' + ry.toFixed(2) + 'deg) translate3d(0,-5px,0)';
            });
            el.addEventListener('mouseleave', function () {
                el.classList.remove('is-tilting');
                el.style.transform = '';
            });
        }

        each($$(SEL), bind);
        if ('MutationObserver' in window) {
            new MutationObserver(function (records) {
                records.forEach(function (rec) {
                    each(rec.addedNodes, function (n) {
                        if (n.nodeType !== 1) return;
                        if (n.matches && n.matches(SEL)) bind(n);
                        each(n.querySelectorAll ? n.querySelectorAll(SEL) : [], bind);
                    });
                });
            }).observe(document.body, { childList: true, subtree: true });
        }
    }

    /* ======================================================================
       6. 按钮磁吸
       ====================================================================== */
    function initMagnetic() {
        if (!finePointer) return;
        each($$('.btn-o'), function (btn) {
            /* 入场动画带 fill:forwards 会压住内联 transform，播完就释放 */
            if (window.getComputedStyle(btn).animationName !== 'none') {
                btn.addEventListener('animationend', function () {
                    btn.style.animation = 'none';
                }, { once: true });
            }
            btn.addEventListener('mousemove', function (e) {
                var r = btn.getBoundingClientRect();
                var dx = (e.clientX - (r.left + r.width / 2)) / r.width * 16;
                var dy = (e.clientY - (r.top + r.height / 2)) / r.height * 12;
                btn.style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0)';
            });
            btn.addEventListener('mouseleave', function () {
                btn.style.transform = '';
            });
        });
    }

    /* ======================================================================
       7. 智能导航栏：下滑收起、上滑出现
       ====================================================================== */
    function initNavbar() {
        var nav = document.getElementById('navbar') || $('.navbar');
        if (!nav) return;
        var last = window.pageYOffset || 0;
        window.addEventListener('scroll', function () {
            var y = window.pageYOffset || document.documentElement.scrollTop || 0;
            var menuOpen = !!$('.nav-menu.open');
            if (!menuOpen && y > 260 && y - last > 8) nav.classList.add('nav-hidden');
            else if (y < last - 6 || y <= 120) nav.classList.remove('nav-hidden');
            last = y;
        }, { passive: true });
    }

    /* ======================================================================
       8. 时间轴：光线生长 + 沿线光点
       ====================================================================== */
    var timeline = null, tlSpark = null, tlHeight = 0;

    function initTimeline() {
        timeline = $('.timeline');
        if (!timeline) return;
        tlSpark = document.createElement('span');
        tlSpark.className = 'm-tl-spark';
        tlSpark.setAttribute('aria-hidden', 'true');
        timeline.appendChild(tlSpark);
        tlHeight = timeline.offsetHeight;
        window.addEventListener('resize', function () { tlHeight = timeline.offsetHeight; });
    }

    /* ======================================================================
       9. 顶部滚动进度条（缺失则补齐）
       ====================================================================== */
    var bar = null;
    function initProgress() {
        /* 公告详情页已有自己的阅读进度条，避免两条重叠 */
        if (document.getElementById('read-progress')) return;
        bar = document.getElementById('scroll-progress');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'scroll-progress';
            bar.setAttribute('aria-hidden', 'true');
            document.body.insertBefore(bar, document.body.firstChild);
        }
    }

    /* ======================================================================
       10. 主循环：视差 / 进度条 / 画布
       ====================================================================== */
    var heroArt = null, heroInner = null, pageHeroBox = null, orbitDeco = null;

    function frame(now) {
        requestAnimationFrame(frame);
        if (document.hidden) return;

        /* 指针缓动：制造"有惯性"的纵深手感 */
        pointer.x += (pointer.tx - pointer.x) * 0.075;
        pointer.y += (pointer.ty - pointer.y) * 0.075;

        var y = window.pageYOffset || document.documentElement.scrollTop || 0;
        if (space) space.scrollY = y;

        if (bar) {
            var max = document.documentElement.scrollHeight - window.innerHeight;
            bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max).toFixed(4) : 0) + ')';
        }

        var vh = window.innerHeight;

        if (heroArt) {
            if (y < vh * 1.4) {
                heroArt.style.transform = 'translate3d(' + (-50 + pointer.x * 1.6).toFixed(2) + '%,' +
                    (y * 0.2 + pointer.y * 9).toFixed(1) + 'px,0) scale(' + (1 + y / 4200).toFixed(4) + ')';
            }
        }
        if (heroInner) {
            if (y < vh * 1.4) {
                var p = Math.min(1, y / (vh * 0.75));
                heroInner.style.transform = 'translate3d(' + (pointer.x * -7).toFixed(2) + 'px,' +
                    (y * -0.07 + pointer.y * -5).toFixed(1) + 'px,0)';
                heroInner.style.opacity = (1 - p * 0.9).toFixed(3);
            }
        }
        if (pageHeroBox) {
            var r = pageHeroBox.getBoundingClientRect();
            if (r.bottom > -100 && r.top < vh) {
                var pp = Math.min(1, Math.max(0, y / (vh * 0.6)));
                pageHeroBox.style.transform = 'translate3d(' + (pointer.x * -6).toFixed(2) + 'px,' +
                    (y * 0.16 + pointer.y * -4).toFixed(1) + 'px,0)';
                pageHeroBox.style.opacity = (1 - pp * 0.75).toFixed(3);
            }
        }
        if (orbitDeco && pageHeroBox) {
            orbitDeco.style.setProperty('--m-rot', (y * 0.05).toFixed(2) + 'deg');
        }

        if (timeline) {
            var tr = timeline.getBoundingClientRect();
            var prog = (vh * 0.76 - tr.top) / Math.max(1, tlHeight * 0.92);
            prog = Math.max(0, Math.min(1, prog));
            timeline.style.setProperty('--tl', prog.toFixed(3));
            if (tlSpark) {
                tlSpark.style.transform = 'translate3d(0,' + (prog * Math.max(0, tlHeight - 16)).toFixed(1) + 'px,0)';
                tlSpark.classList.toggle('on', prog > 0.02 && prog < 0.995);
            }
        }

        if (space) space.draw(now);
    }

    /* ======================================================================
       启动
       ====================================================================== */
    function init() {
        initProgress();
        initSpace();
        initHero();
        initReveal();
        initTilt();
        initMagnetic();
        initNavbar();
        initTimeline();

        heroArt = $('.hero-art');
        heroInner = $('.hero-inner');
        pageHeroBox = $('.page-hero .container');
        orbitDeco = $('.m-orbit-deco');

        requestAnimationFrame(frame);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
