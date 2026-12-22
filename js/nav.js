// OPERA X — navegação rápida entre módulos (barra inferior)
(function () {
    var modulos = [
        { id: 'inicio',      rotulo: 'Início',     icone: 'fa-house',       href: '../' },
        { id: 'gestao',      rotulo: 'Gestão',     icone: 'fa-boxes',       href: '../gestao/' },
        { id: 'dashboard',   rotulo: 'Dashboard',  icone: 'fa-chart-line',  href: '../dashboard/' },
        { id: 'operax',      rotulo: 'Utilidades',icone: 'fa-screwdriver-wrench', href: '../operax/' },
        { id: 'performance', rotulo: 'Rotas e Operação',   icone: 'fa-gauge-high',  href: '../performance/' },
        { id: 'geracao',     rotulo: 'Geração',    icone: 'fa-route',       href: '../geracao/' },
        { id: 'admin',       rotulo: 'Admin',      icone: 'fa-gear',        href: '../admin/' }
    ];
    if (sessionStorage.getItem('globalRole') !== 'super_admin') modulos = modulos.filter(function (m) { return m.id !== 'admin'; });
    var atual = location.pathname.split('/').filter(Boolean).pop() || 'inicio';
    var nav = document.createElement('nav');
    nav.className = 'opera-nav';
    nav.setAttribute('aria-label', 'Módulos do OPERA X');
    nav.innerHTML = modulos.map(function (m) {
        var ativo = m.id === atual ? ' class="ativo" aria-current="page"' : '';
        return '<a href="' + m.href + '"' + ativo + '><i class="fas ' + m.icone + '"></i><span>' + m.rotulo + '</span></a>';
    }).join('');
    document.body.appendChild(nav);
    document.body.classList.add('com-opera-nav');
    // Some apos 5s sem interacao; volta ao tocar/mover/rolar
    var timerNav = null;
    function mostrarNav() {
        nav.classList.remove('nav-oculta');
        clearTimeout(timerNav);
        timerNav = setTimeout(function () { nav.classList.add('nav-oculta'); }, 5000);
    }
    ['pointerdown','pointermove','touchstart','wheel','scroll','keydown'].forEach(function (ev) {
        window.addEventListener(ev, mostrarNav, { passive: true });
    });
    mostrarNav();
})();
