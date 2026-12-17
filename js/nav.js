// OPERA X — navegação rápida entre módulos (barra inferior)
(function () {
    var modulos = [
        { id: 'inicio',      rotulo: 'Início',     icone: 'fa-house',       href: '../' },
        { id: 'gestao',      rotulo: 'Gestão',     icone: 'fa-boxes',       href: '../gestao/' },
        { id: 'dashboard',   rotulo: 'Dashboard',  icone: 'fa-chart-line',  href: '../dashboard/' },
        { id: 'operax',      rotulo: 'Ferramentas',icone: 'fa-screwdriver-wrench', href: '../operax/' },
        { id: 'performance', rotulo: 'Operação',   icone: 'fa-gauge-high',  href: '../performance/' },
        { id: 'admin',       rotulo: 'Admin',      icone: 'fa-gear',        href: '../admin/' }
    ];
    var atual = location.pathname.split('/').filter(Boolean).pop() || 'inicio';
    var nav = document.createElement('nav');
    nav.className = 'opera-nav';
    nav.setAttribute('aria-label', 'Módulos do OPERA X');
    nav.innerHTML = '<div class="nav-brand">OPERA X<small>WMS · GESTÃO LOGÍSTICA</small></div>' + modulos.map(function (m) {
        var ativo = m.id === atual ? ' class="ativo" aria-current="page"' : '';
        return '<a href="' + m.href + '"' + ativo + '><i class="fas ' + m.icone + '"></i><span>' + m.rotulo + '</span></a>';
    }).join('');
    document.body.appendChild(nav);
    document.body.classList.add('com-opera-nav');
})();
