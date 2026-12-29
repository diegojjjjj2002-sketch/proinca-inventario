const SUPABASE_URL = 'https://fauzuxqqmvbkjjhxfjrw.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZhdXp1eHFxbXZia2pqaHhmanJ3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MzgwNDIsImV4cCI6MjExMjQxNDA0Mn0.Jlf0eQpfl2TAwAS2daCKqDnf4MI7tvnISczhCgdePa4';
// =========================================================

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let productos = [];
let solicitudes = [];
let usuarioActual = null;
let modoVisualizacion = localStorage.getItem('vista_inventario') || 'tarjetas';
let modoVistaSolicitudes = localStorage.getItem('vista_solicitudes') || 'tarjetas'; // 'tarjetas' | 'obras'
let codigoObraActivo = 'TODAS';

// Registrar Service Worker para PWA
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// =========================================================
// MODO OSCURO
// =========================================================
function iniciarTema() {
  const tema = localStorage.getItem('tema_proinca') || 'light';
  const icono = document.getElementById('icono-tema');
  if (tema === 'dark') {
    document.documentElement.classList.add('dark');
    if (icono) icono.className = 'fa-solid fa-sun text-xs';
  }
}

function alternarTema() {
  const html = document.documentElement;
  const esOscuro = html.classList.toggle('dark');
  localStorage.setItem('tema_proinca', esOscuro ? 'dark' : 'light');
  const icono = document.getElementById('icono-tema');
  if (icono) icono.className = esOscuro ? 'fa-solid fa-sun text-xs' : 'fa-solid fa-moon text-xs';
}

// =========================================================
// SESIÓN Y ARRANQUE
// =========================================================
async function iniciarApp() {
  iniciarTema();
  actualizarBotonesVista();
  actualizarBotonesVistaSolicitudes();
  const { data: { session } } = await supabaseClient.auth.getSession();
  manejarSesion(session);

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    manejarSesion(session);
  });
}

function manejarSesion(session) {
  if (session) {
    usuarioActual = session.user;
    document.getElementById('login-view').classList.add('hidden');
    document.getElementById('app-view').classList.remove('hidden');
    document.getElementById('user-email-display').textContent = usuarioActual.email;
    cargarProductos();
    cargarSolicitudes();
  } else {
    usuarioActual = null;
    document.getElementById('login-view').classList.remove('hidden');
    document.getElementById('app-view').classList.add('hidden');
  }
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errorEl = document.getElementById('login-error');
  errorEl.classList.add('hidden');

  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) {
    errorEl.textContent = 'Correo o contraseña incorrectos.';
    errorEl.classList.remove('hidden');
  }
});

async function cerrarSesion() {
  await supabaseClient.auth.signOut();
}

// =========================================================
// NAVEGACIÓN Y VISTAS
// =========================================================
function cambiarVista(vista) {
  const secInv = document.getElementById('seccion-inventario');
  const secSol = document.getElementById('seccion-solicitudes');
  const secHis = document.getElementById('seccion-historial');
  const tabInv = document.getElementById('tab-inventario');
  const tabSol = document.getElementById('tab-solicitudes');
  const tabHis = document.getElementById('tab-historial');

  const claseActiva = 'py-2.5 border-b-2 border-[#0b2d71] dark:border-[#00a8e8] text-[#0b2d71] dark:text-[#00a8e8] whitespace-nowrap flex items-center gap-1.5';
  const claseInactiva = 'py-2.5 border-b-2 border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white whitespace-nowrap flex items-center gap-1.5';

  secInv.classList.add('hidden');
  secSol.classList.add('hidden');
  secHis.classList.add('hidden');
  tabInv.className = claseInactiva;
  tabSol.className = claseInactiva;
  tabHis.className = claseInactiva;

  if (vista === 'inventario') {
    secInv.classList.remove('hidden');
    tabInv.className = claseActiva;
  } else if (vista === 'solicitudes') {
    secSol.classList.remove('hidden');
    tabSol.className = claseActiva;
    cargarSolicitudes();
  } else {
    secHis.classList.remove('hidden');
    tabHis.className = claseActiva;
    cargarHistorial();
  }
}

function cambiarModoVisualizacion(modo) {
  modoVisualizacion = modo;
  localStorage.setItem('vista_inventario', modo);
  actualizarBotonesVista();
  renderizarProductos();
}

function actualizarBotonesVista() {
  const btnT = document.getElementById('btn-vista-tarjetas');
  const btnL = document.getElementById('btn-vista-tabla');
  if (!btnT || !btnL) return;
  const activo = 'px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-700 text-[#0b2d71] dark:text-white shadow-sm transition';
  const inactivo = 'px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white transition';
  btnT.className = modoVisualizacion === 'tarjetas' ? activo : inactivo;
  btnL.className = modoVisualizacion === 'tabla' ? activo : inactivo;
}

// =========================================================
// LÓGICA DE STOCK Y BARRA DE PROGRESO
// =========================================================
function obtenerEstadoStock(p) {
  const actual = Number(p.stock_actual || 0);
  const min = Number(p.stock_minimo || 0);
  const max = p.stock_maximo !== null && p.stock_maximo !== '' ? Number(p.stock_maximo) : null;

  let porcentaje = 0;
  if (max && max > 0) {
    porcentaje = Math.min(100, Math.max(0, Math.round((actual / max) * 100)));
  } else if (min > 0) {
    porcentaje = Math.min(100, Math.max(0, Math.round((actual / (min * 2)) * 100)));
  } else {
    porcentaje = actual > 0 ? 100 : 0;
  }

  if (actual <= min) {
    const sugerido = max && max > actual ? (max - actual) : Math.max(0, min - actual);
    return { tipo: 'BAJO', etiqueta: 'Stock Bajo', sugerido, porcentaje, barColor: 'bg-red-500' };
  }
  if (max !== null && max > 0 && actual > max) {
    return { tipo: 'EXCESO', etiqueta: 'Exceso', exceso: actual - max, porcentaje: 100, barColor: 'bg-amber-500' };
  }
  return { tipo: 'OPTIMO', etiqueta: 'Óptimo', porcentaje, barColor: 'bg-emerald-500' };
}

// =========================================================
// CARGAR Y RENDERIZAR PRODUCTOS
// =========================================================
async function cargarProductos() {
  const { data, error } = await supabaseClient
    .from('productos')
    .select('*')
    .order('nombre', { ascending: true });

  if (error) {
    alert('Error cargando productos: ' + error.message);
    return;
  }

  productos = data || [];
  actualizarEstadisticas();
  actualizarFiltroCategorias();
  renderizarProductos();
}

function actualizarEstadisticas() {
  let bajos = 0, optimos = 0, excesos = 0, valorTotal = 0;
  const total = productos.length;

  productos.forEach(p => {
    const est = obtenerEstadoStock(p);
    if (est.tipo === 'BAJO') bajos++;
    else if (est.tipo === 'EXCESO') excesos++;
    else optimos++;
    valorTotal += Number(p.stock_actual || 0) * Number(p.costo_unitario || 0);
  });

  const pctBajo = total > 0 ? Math.round((bajos / total) * 100) : 0;
  const pctOptimo = total > 0 ? Math.round((optimos / total) * 100) : 0;
  const pctExceso = total > 0 ? Math.round((excesos / total) * 100) : 0;

  document.getElementById('stat-total').textContent = total;
  document.getElementById('stat-bajo').textContent = bajos;
  document.getElementById('stat-optimo').textContent = optimos;
  document.getElementById('stat-exceso').textContent = excesos;
  document.getElementById('stat-valor').textContent = '$' + valorTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  document.getElementById('pct-bajo').textContent = pctBajo + '%';
  document.getElementById('bar-bajo').style.width = pctBajo + '%';
  document.getElementById('pct-optimo').textContent = pctOptimo + '%';
  document.getElementById('bar-optimo').style.width = pctOptimo + '%';
  document.getElementById('pct-exceso').textContent = pctExceso + '%';
  document.getElementById('bar-exceso').style.width = pctExceso + '%';

  const dotBajo = document.getElementById('dot-bajo');
  if (dotBajo) dotBajo.classList.toggle('hidden', bajos === 0);
}

function actualizarFiltroCategorias() {
  const select = document.getElementById('filtro-categoria');
  const valorActual = select.value;
  const categorias = [...new Set(productos.map(p => p.categoria || 'General'))].sort();
  select.innerHTML = '<option value="TODAS">Todas las categorías</option>' +
    categorias.map(c => `<option value="${c}">${c}</option>`).join('');
  if (categorias.includes(valorActual)) select.value = valorActual;
}

function filtrarPorEstado(estado) {
  document.getElementById('filtro-estado').value = estado;

  const anillos = {
    TODOS: ['ring-2', 'ring-[#0b2d71]', 'dark:ring-[#00a8e8]'],
    BAJO: ['ring-2', 'ring-red-500'],
    OPTIMO: ['ring-2', 'ring-emerald-500'],
    EXCESO: ['ring-2', 'ring-amber-500']
  };

  document.querySelectorAll('.kpi-card').forEach(card => {
    card.classList.remove('ring-2', 'ring-[#0b2d71]', 'dark:ring-[#00a8e8]', 'ring-red-500', 'ring-emerald-500', 'ring-amber-500');
  });

  const activa = document.getElementById('card-' + estado);
  if (activa && anillos[estado]) activa.classList.add(...anillos[estado]);

  renderizarProductos();
}

function renderizarProductos() {
  const texto = document.getElementById('buscador').value.toLowerCase().trim();
  const cat = document.getElementById('filtro-categoria').value;
  const estadoFiltro = document.getElementById('filtro-estado').value;

  const filtrados = productos.filter(p => {
    const est = obtenerEstadoStock(p).tipo;
    if (estadoFiltro !== 'TODOS' && est !== estadoFiltro) return false;
    if (cat !== 'TODAS' && (p.categoria || 'General') !== cat) return false;
    if (texto) {
      const cadena = `${p.nombre} ${p.codigo || ''} ${p.marca || ''} ${p.ubicacion || ''} ${p.categoria || ''}`.toLowerCase();
      return cadena.includes(texto);
    }
    return true;
  });

  const grid = document.getElementById('grid-productos');
  const tablaCont = document.getElementById('tabla-productos-contenedor');
  const tbody = document.getElementById('tbody-productos');
  const vacio = document.getElementById('sin-productos');

  if (filtrados.length === 0) {
    grid.classList.add('hidden');
    tablaCont.classList.add('hidden');
    vacio.classList.remove('hidden');
    return;
  }

  vacio.classList.add('hidden');

  if (modoVisualizacion === 'tarjetas') {
    grid.classList.remove('hidden');
    tablaCont.classList.add('hidden');

    grid.innerHTML = filtrados.map(p => {
      const est = obtenerEstadoStock(p);
      let badgeHTML = '';
      let alertaHTML = '';

      if (est.tipo === 'BAJO') {
        badgeHTML = `<span class="px-2.5 py-0.5 text-xs font-bold rounded-full bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400">Stock Bajo</span>`;
        if (p.stock_maximo) {
          alertaHTML = `<p class="text-xs text-red-600 dark:text-red-400 font-semibold mt-1.5"><i class="fa-solid fa-cart-shopping mr-1"></i>Pedir: <b>${est.sugerido}</b> ${p.unidad_medida || 'Unid'}</p>`;
        }
      } else if (est.tipo === 'EXCESO') {
        badgeHTML = `<span class="px-2.5 py-0.5 text-xs font-bold rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400">Exceso (+${est.exceso})</span>`;
      } else {
        badgeHTML = `<span class="px-2.5 py-0.5 text-xs font-bold rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400">Óptimo</span>`;
      }

      const foto = p.foto_url || 'https://placehold.co/400x300/e2e8f0/94a3b8?text=Sin+Foto';

      return `
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm flex flex-col hover:shadow-lg hover:-translate-y-0.5 transition duration-200">
          <div class="relative h-44 bg-slate-100 dark:bg-slate-800">
            <img src="${foto}" alt="${p.nombre}" class="w-full h-full object-cover" />
            <div class="absolute top-2.5 left-2.5">${badgeHTML}</div>
            ${p.codigo ? `<span class="absolute top-2.5 right-2.5 px-2 py-0.5 text-xs bg-slate-900/75 text-white rounded-lg font-mono">${p.codigo}</span>` : ''}
          </div>
          <div class="p-4 flex-1 flex flex-col">
            <h3 class="font-bold text-slate-800 dark:text-white leading-snug">${p.nombre}</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${p.categoria || 'General'} ${p.marca ? '• ' + p.marca : ''}</p>
            ${p.ubicacion ? `<p class="text-xs text-slate-500 dark:text-slate-400 mt-1"><i class="fa-solid fa-location-dot text-[#00a8e8] mr-1"></i>${p.ubicacion}</p>` : ''}

            <div class="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div class="flex items-baseline justify-between mb-1.5">
                <div>
                  <span class="text-2xl font-extrabold text-slate-800 dark:text-white">${Number(p.stock_actual)}</span>
                  <span class="text-xs text-slate-500 dark:text-slate-400 ml-1">${p.unidad_medida || 'Unid'}</span>
                </div>
                <div class="text-right text-xs text-slate-500 dark:text-slate-400">
                  <span>Mín: <b>${p.stock_minimo}</b></span>
                  ${p.stock_maximo !== null ? `<span class="ml-2">Máx: <b>${p.stock_maximo}</b></span>` : ''}
                </div>
              </div>
              <div class="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                <div class="${est.barColor} h-2 rounded-full transition-all duration-300" style="width: ${est.porcentaje}%"></div>
              </div>
              ${alertaHTML}
            </div>

            <div class="mt-auto pt-4 flex gap-2">
              <button onclick="abrirModalMovimiento('${p.id}', 'ENTRADA')" class="flex-1 py-2 text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-xl transition">
                <i class="fa-solid fa-plus mr-1"></i>Entrada
              </button>
              <button onclick="abrirModalMovimiento('${p.id}', 'SALIDA')" class="flex-1 py-2 text-xs font-bold bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/60 rounded-xl transition">
                <i class="fa-solid fa-minus mr-1"></i>Salida
              </button>
              <button onclick="abrirModalProducto('${p.id}')" class="px-3 py-2 text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition" title="Editar">
                <i class="fa-solid fa-pen"></i>
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  } else {
    grid.classList.add('hidden');
    tablaCont.classList.remove('hidden');

    tbody.innerHTML = filtrados.map(p => {
      const est = obtenerEstadoStock(p);
      const foto = p.foto_url || 'https://placehold.co/80x80/e2e8f0/94a3b8?text=Img';
      const badge = est.tipo === 'BAJO'
        ? '<span class="px-2 py-0.5 text-xs font-bold rounded-full bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400">Stock Bajo</span>'
        : est.tipo === 'EXCESO'
          ? '<span class="px-2 py-0.5 text-xs font-bold rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400">Exceso</span>'
          : '<span class="px-2 py-0.5 text-xs font-bold rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400">Óptimo</span>';

      return `
        <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
          <td class="px-4 py-3">
            <div class="flex items-center gap-3">
              <img src="${foto}" class="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0" />
              <div>
                <p class="font-bold text-slate-800 dark:text-white">${p.nombre}</p>
                <p class="text-xs text-slate-500 dark:text-slate-400 font-mono">${p.codigo || 'Sin SKU'} ${p.marca ? '• ' + p.marca : ''}</p>
              </div>
            </div>
          </td>
          <td class="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
            <p class="font-semibold">${p.categoria || 'General'}</p>
            <p class="text-slate-400">${p.ubicacion || '-'}</p>
          </td>
          <td class="px-4 py-3 min-w-[140px]">
            <div class="flex items-baseline gap-1 mb-1">
              <span class="font-extrabold text-slate-800 dark:text-white">${Number(p.stock_actual)}</span>
              <span class="text-xs text-slate-500">${p.unidad_medida || 'Unid'}</span>
            </div>
            <div class="w-28 bg-slate-200 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
              <div class="${est.barColor} h-1.5 rounded-full" style="width: ${est.porcentaje}%"></div>
            </div>
          </td>
          <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Mín: <b>${p.stock_minimo}</b> / Máx: <b>${p.stock_maximo ?? '-'}</b>
          </td>
          <td class="px-4 py-3 whitespace-nowrap">${badge}</td>
          <td class="px-4 py-3 text-right whitespace-nowrap">
            <div class="inline-flex gap-1.5">
              <button onclick="abrirModalMovimiento('${p.id}', 'ENTRADA')" class="p-2 text-xs bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 rounded-lg" title="Entrada"><i class="fa-solid fa-plus"></i></button>
              <button onclick="abrirModalMovimiento('${p.id}', 'SALIDA')" class="p-2 text-xs bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-400 hover:bg-red-100 rounded-lg" title="Salida"><i class="fa-solid fa-minus"></i></button>
              <button onclick="abrirModalProducto('${p.id}')" class="p-2 text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 rounded-lg" title="Editar"><i class="fa-solid fa-pen"></i></button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }
}

// =========================================================
// MODAL PRODUCTO (CREAR / EDITAR / ELIMINAR)
// =========================================================
function abrirModalProducto(id = null) {
  const form = document.getElementById('form-producto');
  form.reset();
  document.getElementById('prod-id').value = '';
  document.getElementById('prod-foto-actual').value = '';
  document.getElementById('preview-foto').src = 'https://placehold.co/120x120/e2e8f0/64748b?text=Sin+Foto';
  document.getElementById('btn-eliminar-prod').classList.add('hidden');
  document.getElementById('modal-producto-titulo').textContent = 'Nuevo Producto';

  if (id) {
    const p = productos.find(x => x.id === id);
    if (!p) return;
    document.getElementById('modal-producto-titulo').textContent = 'Editar Producto';
    document.getElementById('prod-id').value = p.id;
    document.getElementById('prod-nombre').value = p.nombre || '';
    document.getElementById('prod-codigo').value = p.codigo || '';
    document.getElementById('prod-categoria').value = p.categoria || 'General';
    document.getElementById('prod-marca').value = p.marca || '';
    document.getElementById('prod-ubicacion').value = p.ubicacion || '';
    document.getElementById('prod-stock').value = p.stock_actual ?? 0;
    document.getElementById('prod-minimo').value = p.stock_minimo ?? 0;
    document.getElementById('prod-maximo').value = p.stock_maximo ?? '';
    document.getElementById('prod-unidad').value = p.unidad_medida || 'Unidad';
    document.getElementById('prod-costo').value = p.costo_unitario ?? 0;
    document.getElementById('prod-precio').value = p.precio_venta ?? 0;
    document.getElementById('prod-proveedor').value = p.proveedor || '';
    document.getElementById('prod-descripcion').value = p.descripcion || '';
    document.getElementById('prod-foto-actual').value = p.foto_url || '';
    if (p.foto_url) document.getElementById('preview-foto').src = p.foto_url;
    document.getElementById('btn-eliminar-prod').classList.remove('hidden');
  }

  document.getElementById('modal-producto').classList.remove('hidden');
}

function cerrarModalProducto() {
  document.getElementById('modal-producto').classList.add('hidden');
}

function previsualizarFoto(event) {
  const file = event.target.files[0];
  if (file) document.getElementById('preview-foto').src = URL.createObjectURL(file);
}

document.getElementById('form-producto').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('btn-guardar-prod');
  btn.disabled = true;
  btn.textContent = 'Guardando...';

  try {
    const id = document.getElementById('prod-id').value;
    let fotoUrl = document.getElementById('prod-foto-actual').value || null;
    const archivoFoto = document.getElementById('prod-foto').files[0];

    if (archivoFoto) {
      fotoUrl = await subirFotoStorage(archivoFoto, 'prod');
    }

    const codigoVal = document.getElementById('prod-codigo').value.trim();
    const maxVal = document.getElementById('prod-maximo').value;

    const datos = {
      nombre: document.getElementById('prod-nombre').value.trim(),
      codigo: codigoVal === '' ? null : codigoVal,
      categoria: document.getElementById('prod-categoria').value.trim() || 'General',
      marca: document.getElementById('prod-marca').value.trim() || null,
      ubicacion: document.getElementById('prod-ubicacion').value.trim() || null,
      stock_actual: parseFloat(document.getElementById('prod-stock').value) || 0,
      stock_minimo: parseFloat(document.getElementById('prod-minimo').value) || 0,
      stock_maximo: maxVal === '' ? null : parseFloat(maxVal),
      unidad_medida: document.getElementById('prod-unidad').value.trim() || 'Unidad',
      costo_unitario: parseFloat(document.getElementById('prod-costo').value) || 0,
      precio_venta: parseFloat(document.getElementById('prod-precio').value) || 0,
      proveedor: document.getElementById('prod-proveedor').value.trim() || null,
      descripcion: document.getElementById('prod-descripcion').value.trim() || null,
      foto_url: fotoUrl,
      updated_at: new Date().toISOString()
    };

    if (id) {
      const { error } = await supabaseClient.from('productos').update(datos).eq('id', id);
      if (error) throw error;
    } else {
      const { error } = await supabaseClient.from('productos').insert([datos]);
      if (error) throw error;
    }

    cerrarModalProducto();
    await cargarProductos();
  } catch (err) {
    alert('Error al guardar: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar';
  }
});

async function eliminarProducto() {
  const id = document.getElementById('prod-id').value;
  if (!id || !confirm('¿Seguro que deseas eliminar este producto y su historial?')) return;

  const { error } = await supabaseClient.from('productos').delete().eq('id', id);
  if (error) return alert('Error al eliminar: ' + error.message);

  cerrarModalProducto();
  cargarProductos();
}

// =========================================================
// MOVIMIENTOS E HISTORIAL
// =========================================================
function abrirModalMovimiento(prodId, tipo) {
  const p = productos.find(x => x.id === prodId);
  if (!p) return;

  document.getElementById('form-movimiento').reset();
  document.getElementById('mov-prod-id').value = prodId;
  document.getElementById('mov-tipo').value = tipo;
  document.getElementById('mov-prod-nombre').textContent = p.nombre;
  document.getElementById('mov-stock-actual').textContent = `${p.stock_actual} ${p.unidad_medida || 'Unid'}`;

  const btn = document.getElementById('btn-confirmar-mov');
  if (tipo === 'ENTRADA') {
    document.getElementById('mov-titulo').textContent = 'Registrar Entrada (+)';
    btn.className = 'px-5 py-2 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold shadow-sm';
  } else {
    document.getElementById('mov-titulo').textContent = 'Registrar Salida (-)';
    btn.className = 'px-5 py-2 text-xs bg-red-600 hover:bg-red-700 text-white rounded-xl font-semibold shadow-sm';
  }

  document.getElementById('modal-movimiento').classList.remove('hidden');
  document.getElementById('mov-cantidad').focus();
}

function cerrarModalMovimiento() {
  document.getElementById('modal-movimiento').classList.add('hidden');
}

document.getElementById('form-movimiento').addEventListener('submit', async (e) => {
  e.preventDefault();
  const prodId = document.getElementById('mov-prod-id').value;
  const tipo = document.getElementById('mov-tipo').value;
  const cantidad = parseFloat(document.getElementById('mov-cantidad').value);
  const motivo = document.getElementById('mov-motivo').value.trim();

  const p = productos.find(x => x.id === prodId);
  if (!p || isNaN(cantidad) || cantidad <= 0) return;

  const stockAnterior = Number(p.stock_actual);
  const stockNuevo = tipo === 'ENTRADA' ? stockAnterior + cantidad : Math.max(0, stockAnterior - cantidad);

  const { error: errProd } = await supabaseClient
    .from('productos')
    .update({ stock_actual: stockNuevo, updated_at: new Date().toISOString() })
    .eq('id', prodId);

  if (errProd) return alert('Error actualizando stock: ' + errProd.message);

  await supabaseClient.from('movimientos').insert([{
    producto_id: prodId,
    tipo,
    cantidad,
    stock_anterior: stockAnterior,
    stock_nuevo: stockNuevo,
    motivo: motivo || null,
    usuario_email: usuarioActual?.email || null
  }]);

  cerrarModalMovimiento();
  cargarProductos();
});

async function cargarHistorial() {
  const { data, error } = await supabaseClient
    .from('movimientos')
    .select('*, productos(nombre, unidad_medida)')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) return alert('Error cargando historial: ' + error.message);

  const tbody = document.getElementById('tabla-historial');
  if (!data || data.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center py-8 text-slate-400">Aún no hay movimientos registrados.</td></tr>';
    return;
  }

  tbody.innerHTML = data.map(m => {
    const fecha = new Date(m.created_at).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' });
    const badge = m.tipo === 'ENTRADA'
      ? '<span class="px-2 py-0.5 text-xs font-bold rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400">ENTRADA</span>'
      : '<span class="px-2 py-0.5 text-xs font-bold rounded-full bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400">SALIDA</span>';

    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">
        <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">${fecha}</td>
        <td class="px-4 py-3 font-semibold text-slate-800 dark:text-white">${m.productos?.nombre || 'Eliminado'}</td>
        <td class="px-4 py-3">${badge}</td>
        <td class="px-4 py-3 font-bold">${m.tipo === 'ENTRADA' ? '+' : '-'}${m.cantidad}</td>
        <td class="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">${m.stock_anterior} → <b>${m.stock_nuevo}</b></td>
        <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${m.usuario_email || '-'}</td>
        <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${m.motivo || '-'}</td>
      </tr>
    `;
  }).join('');
}

// =========================================================
// EXPORTAR CSV (INVENTARIO Y POR CÓDIGO DE OBRA)
// =========================================================
function exportarCSV() {
  if (productos.length === 0) return alert('No hay productos para exportar.');
  const encabezados = ['Codigo', 'Nombre', 'Categoria', 'Marca', 'Ubicacion', 'Stock Actual', 'Stock Minimo', 'Stock Maximo', 'Unidad', 'Estado', 'Costo', 'Precio', 'Proveedor'];
  const filas = productos.map(p => [
    p.codigo || '', p.nombre, p.categoria || '', p.marca || '', p.ubicacion || '',
    p.stock_actual, p.stock_minimo, p.stock_maximo ?? '', p.unidad_medida || '',
    obtenerEstadoStock(p).etiqueta, p.costo_unitario, p.precio_venta, p.proveedor || ''
  ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));

  descargarCSV(`inventario_proinca_${new Date().toISOString().slice(0, 10)}.csv`, encabezados, filas);
}

function exportarSolicitudesPorObraCSV(codigo) {
  const lista = solicitudes.filter(s => (s.codigo_obra || 'SIN_CODIGO') === codigo);
  if (lista.length === 0) return alert('No hay solicitudes para este código de obra.');

  const encabezados = ['Fecha', 'Codigo Obra', 'Obra', 'Solicitante', 'Materiales', 'Cantidad', 'Unidad', 'Estado', 'Tienda', 'Precio ($)', 'Comprado Por', 'Notas'];
  const filas = lista.map(s => [
    new Date(s.created_at).toLocaleString('es-VE'),
    s.codigo_obra || 'SIN CÓDIGO',
    s.obra || '',
    s.solicitante || '',
    String(s.descripcion || '').replace(/\n/g, ' | '),
    s.cantidad ?? '',
    s.unidad || '',
    s.estado || '',
    s.donde_se_compro || '',
    s.precio_compra ?? '',
    s.comprado_por || '',
    s.notas_compra || s.notas_solicitud || ''
  ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));

  descargarCSV(`compras_obra_${codigo}_${new Date().toISOString().slice(0, 10)}.csv`, encabezados, filas);
}

function descargarCSV(nombreArchivo, encabezados, filas) {
  const csv = '\uFEFF' + [encabezados.join(','), ...filas].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = nombreArchivo;
  link.click();
}

// =========================================================
// MÓDULO DE SOLICITUDES DE COMPRA + CÓDIGO DE OBRA
// =========================================================
function previsualizarFotoGenerica(event, imgId) {
  const file = event.target.files[0];
  if (file) document.getElementById(imgId).src = URL.createObjectURL(file);
}

async function subirFotoStorage(archivo, prefijo) {
  const nombreLimpio = `${prefijo}-${Date.now()}-${archivo.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
  const { error } = await supabaseClient.storage.from('fotos-inventario').upload(nombreLimpio, archivo);
  if (error) throw error;
  const { data } = supabaseClient.storage.from('fotos-inventario').getPublicUrl(nombreLimpio);
  return data.publicUrl;
}

function cambiarVistaSolicitudes(modo) {
  modoVistaSolicitudes = modo;
  localStorage.setItem('vista_solicitudes', modo);
  actualizarBotonesVistaSolicitudes();
  renderizarSolicitudes();
}

function actualizarBotonesVistaSolicitudes() {
  const btnT = document.getElementById('btn-sol-tarjetas');
  const btnO = document.getElementById('btn-sol-obras');
  if (!btnT || !btnO) return;
  const activo = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-700 text-[#0b2d71] dark:text-white shadow-sm transition';
  const inactivo = 'px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white transition';
  btnT.className = modoVistaSolicitudes === 'tarjetas' ? activo : inactivo;
  btnO.className = modoVistaSolicitudes === 'obras' ? activo : inactivo;
}

function seleccionarCodigoObra(codigo) {
  codigoObraActivo = codigo || 'TODAS';
  const sel = document.getElementById('filtro-codigo-obra');
  if (sel) sel.value = codigoObraActivo;
  renderizarSolicitudes();
}

function actualizarFiltrosCodigoObra() {
  const sel = document.getElementById('filtro-codigo-obra');
  const pildoras = document.getElementById('pildoras-obras');
  const datalist = document.getElementById('lista-codigos-obra');

  const mapaObras = {};
  solicitudes.forEach(s => {
    const cod = (s.codigo_obra || '').trim().toUpperCase();
    if (!cod) return;
    if (!mapaObras[cod]) mapaObras[cod] = { codigo: cod, obra: s.obra || '', count: 0 };
    mapaObras[cod].count++;
  });

  const codigos = Object.keys(mapaObras).sort();

  if (sel) {
    sel.innerHTML = '<option value="TODAS">Todos los códigos de obra</option>' +
      codigos.map(c => `<option value="${c}">#${c} (${mapaObras[c].count})</option>`).join('') +
      '<option value="SIN_CODIGO">Sin código asignado</option>';
    if (codigos.includes(codigoObraActivo) || codigoObraActivo === 'SIN_CODIGO') {
      sel.value = codigoObraActivo;
    } else {
      codigoObraActivo = 'TODAS';
      sel.value = 'TODAS';
    }
  }

  if (datalist) {
    datalist.innerHTML = codigos.map(c => `<option value="${c}">${mapaObras[c].obra}</option>`).join('');
  }

  if (pildoras) {
    if (codigos.length === 0) {
      pildoras.innerHTML = '';
      pildoras.classList.add('hidden');
    } else {
      pildoras.classList.remove('hidden');
      const btnTodas = `
        <button onclick="seleccionarCodigoObra('TODAS')"
          class="px-3 py-1 rounded-full text-xs font-semibold transition ${codigoObraActivo === 'TODAS' ? 'bg-[#0b2d71] text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#0b2d71]'}">
          Todas (${solicitudes.length})
        </button>`;
      const btnsCodigos = codigos.map(c => `
        <button onclick="seleccionarCodigoObra('${c}')"
          class="px-3 py-1 rounded-full text-xs font-semibold transition flex items-center gap-1.5 ${codigoObraActivo === c ? 'bg-[#00a8e8] text-white shadow-xs' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#00a8e8]'}">
          <span class="font-mono">#${c}</span>
          <span class="px-1.5 py-0.2 rounded-full text-[10px] ${codigoObraActivo === c ? 'bg-white/25 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'}">${mapaObras[c].count}</span>
        </button>`).join('');
      pildoras.innerHTML = btnTodas + btnsCodigos;
    }
  }
}

async function cargarSolicitudes() {
  const { data, error } = await supabaseClient
    .from('solicitudes_compra')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) return console.error('Error cargando solicitudes:', error.message);

  solicitudes = data || [];

  const pendientes = solicitudes.filter(s => s.estado === 'PENDIENTE' || s.estado === 'EN_REVISION').length;
  const badge = document.getElementById('badge-solicitudes');
  if (badge) {
    badge.textContent = pendientes;
    badge.classList.toggle('hidden', pendientes === 0);
  }

  actualizarFiltrosCodigoObra();
  renderizarSolicitudes();
}

function renderizarBannerObra(filtradas) {
  const banner = document.getElementById('banner-resumen-obra');
  if (!banner) return;

  if (codigoObraActivo === 'TODAS' || codigoObraActivo === 'SIN_CODIGO' || filtradas.length === 0) {
    banner.classList.add('hidden');
    return;
  }

  const totalSolicitudes = filtradas.length;
  const totalPendientes = filtradas.filter(s => s.estado === 'PENDIENTE' || s.estado === 'EN_REVISION').length;
  const totalCompradas = filtradas.filter(s => s.estado === 'COMPRADO' || s.estado === 'ENTREGADO').length;
  const montoInvertido = filtradas.reduce((acc, s) => acc + (Number(s.precio_compra) || 0), 0);
  const nombreObra = filtradas[0]?.obra || '';

  banner.classList.remove('hidden');
  banner.innerHTML = `
    <div class="bg-gradient-to-r from-[#08225a] via-[#0b2d71] to-[#0077c8] text-white rounded-2xl p-4 sm:p-5 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div>
        <div class="flex items-center gap-2">
          <span class="px-2.5 py-0.5 rounded-lg bg-white/15 font-mono text-xs font-bold">#${codigoObraActivo}</span>
          <span class="text-xs text-blue-200 font-medium">Resumen acumulado de obra</span>
        </div>
        <h3 class="text-lg font-extrabold mt-1">${nombreObra || 'Obra ' + codigoObraActivo}</h3>
        <div class="flex flex-wrap gap-4 mt-2 text-xs text-blue-100">
          <span><b class="text-white">${totalSolicitudes}</b> solicitudes</span>
          <span><b class="text-amber-300">${totalPendientes}</b> pendientes</span>
          <span><b class="text-emerald-300">${totalCompradas}</b> compradas/entregadas</span>
          <span>Invertido: <b class="text-white text-sm">$${montoInvertido.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></span>
        </div>
      </div>
      <div class="flex flex-wrap gap-2 shrink-0">
        <button onclick="exportarSolicitudesPorObraCSV('${codigoObraActivo}')"
          class="px-3.5 py-2 text-xs font-bold bg-white/15 hover:bg-white/25 rounded-xl transition flex items-center gap-1.5">
          <i class="fa-solid fa-file-csv"></i>Exportar obra
        </button>
        <button onclick="abrirModalSolicitud(null, '${codigoObraActivo}', '${String(nombreObra).replace(/'/g, "\\'")}')"
          class="px-3.5 py-2 text-xs font-bold bg-[#00a8e8] hover:bg-sky-400 text-white rounded-xl transition flex items-center gap-1.5">
          <i class="fa-solid fa-plus"></i>Agregar solicitud a #${codigoObraActivo}
        </button>
        <button onclick="seleccionarCodigoObra('TODAS')"
          class="px-3 py-2 text-xs font-semibold bg-white/10 hover:bg-white/20 rounded-xl transition" title="Quitar filtro">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
    </div>
  `;
}

function renderizarSolicitudes() {
  const texto = (document.getElementById('buscador-solicitudes')?.value || '').toLowerCase().trim();
  const estadoFiltro = document.getElementById('filtro-estado-solicitud')?.value || 'TODAS';

  actualizarFiltrosCodigoObra();

  const filtradas = solicitudes.filter(s => {
    const cod = (s.codigo_obra || '').trim().toUpperCase();
    if (codigoObraActivo === 'SIN_CODIGO' && cod !== '') return false;
    if (codigoObraActivo !== 'TODAS' && codigoObraActivo !== 'SIN_CODIGO' && cod !== codigoObraActivo) return false;
    if (estadoFiltro !== 'TODAS' && s.estado !== estadoFiltro) return false;
    if (texto) {
      const cadena = `${s.codigo_obra || ''} ${s.descripcion} ${s.obra} ${s.solicitante} ${s.donde_se_compro || ''} ${s.comprado_por || ''}`.toLowerCase();
      return cadena.includes(texto);
    }
    return true;
  });

  renderizarBannerObra(filtradas);

  const grid = document.getElementById('grid-solicitudes');
  const vistaObras = document.getElementById('vista-obras-solicitudes');
  const vacio = document.getElementById('sin-solicitudes');
  if (!grid || !vacio) return;

  if (filtradas.length === 0) {
    grid.classList.add('hidden');
    if (vistaObras) vistaObras.classList.add('hidden');
    vacio.classList.remove('hidden');
    return;
  }

  vacio.classList.add('hidden');

  const estilosEstado = {
    PENDIENTE: { label: 'Pendiente', clase: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-400', icono: 'fa-clock' },
    EN_REVISION: { label: 'En Revisión', clase: 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-400', icono: 'fa-magnifying-glass-dollar' },
    COMPRADO: { label: 'Comprado', clase: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400', icono: 'fa-bag-shopping' },
    ENTREGADO: { label: 'Entregado', clase: 'bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-400', icono: 'fa-circle-check' },
    RECHAZADO: { label: 'Rechazado', clase: 'bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400', icono: 'fa-circle-xmark' }
  };

  if (modoVistaSolicitudes === 'obras' && vistaObras) {
    grid.classList.add('hidden');
    vistaObras.classList.remove('hidden');

    const grupos = {};
    filtradas.forEach(s => {
      const key = (s.codigo_obra || '').trim().toUpperCase() || 'SIN CÓDIGO';
      if (!grupos[key]) grupos[key] = { codigo: key, obra: s.obra || '', items: [] };
      grupos[key].items.push(s);
    });

    vistaObras.innerHTML = Object.values(grupos).map(g => {
      const invertido = g.items.reduce((acc, s) => acc + (Number(s.precio_compra) || 0), 0);
      return `
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
          <div class="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <button onclick="seleccionarCodigoObra('${g.codigo === 'SIN CÓDIGO' ? 'SIN_CODIGO' : g.codigo}')"
                class="px-2.5 py-1 rounded-lg bg-[#0b2d71] text-white font-mono text-xs font-bold hover:opacity-90">
                #${g.codigo}
              </button>
              <span class="font-bold text-sm text-slate-800 dark:text-white">${g.obra || 'Sin nombre de obra'}</span>
              <span class="text-xs text-slate-400">(${g.items.length} solicitudes)</span>
            </div>
            <div class="flex items-center gap-3 text-xs">
              <span class="font-bold text-emerald-700 dark:text-emerald-400">Invertido: $${invertido.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
              ${g.codigo !== 'SIN CÓDIGO' ? `<button onclick="exportarSolicitudesPorObraCSV('${g.codigo}')" class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 font-semibold"><i class="fa-solid fa-file-csv mr-1"></i>CSV</button>` : ''}
            </div>
          </div>
          <div class="divide-y divide-slate-100 dark:divide-slate-800">
            ${g.items.map(s => {
              const est = estilosEstado[s.estado] || estilosEstado.PENDIENTE;
              const fecha = new Date(s.created_at).toLocaleDateString('es-VE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
              return `
                <div class="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition">
                  <div class="space-y-1 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="px-2 py-0.5 text-[11px] font-bold rounded-full ${est.clase}"><i class="fa-solid ${est.icono} mr-1"></i>${est.label}</span>
                      <span class="text-xs text-slate-400">${fecha}</span>
                      <span class="text-xs text-slate-500">• Solicita: <b>${s.solicitante}</b></span>
                    </div>
                    <p class="text-sm font-semibold text-slate-800 dark:text-white">${String(s.descripcion || '').replace(/\n/g, '<br>')}</p>
                    ${s.donde_se_compro || s.precio_compra ? `<p class="text-xs text-emerald-700 dark:text-emerald-400">${s.donde_se_compro ? 'Tienda: ' + s.donde_se_compro : ''} ${s.precio_compra ? ' • $' + Number(s.precio_compra).toFixed(2) : ''}</p>` : ''}
                  </div>
                  <div class="flex gap-2 shrink-0">
                    <button onclick="abrirModalGestionCompra('${s.id}')" class="px-3 py-1.5 text-xs font-bold bg-[#0b2d71] text-white rounded-xl">Gestionar</button>
                    <button onclick="abrirModalSolicitud('${s.id}')" class="px-2.5 py-1.5 text-xs bg-slate-100 dark:bg-slate-800 rounded-xl"><i class="fa-solid fa-pen"></i></button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');
    return;
  }

  if (vistaObras) vistaObras.classList.add('hidden');
  grid.classList.remove('hidden');

  grid.innerHTML = filtradas.map(s => {
    const est = estilosEstado[s.estado] || estilosEstado.PENDIENTE;
    const fechaCreacion = new Date(s.created_at).toLocaleDateString('es-VE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    const esUrgente = String(s.tiempo_requerido || '').toLowerCase().includes('hoy') || String(s.tiempo_requerido || '').toLowerCase().includes('urgente');
    const codObra = (s.codigo_obra || '').trim().toUpperCase();

    const bloqueCompra = (s.estado === 'COMPRADO' || s.estado === 'ENTREGADO' || s.donde_se_compro || s.precio_compra || s.foto_compra_url) ? `
      <div class="mt-3 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 text-xs space-y-1">
        <p class="font-bold text-emerald-800 dark:text-emerald-400"><i class="fa-solid fa-check-double mr-1"></i>Datos de Compra</p>
        ${s.donde_se_compro ? `<p class="text-slate-700 dark:text-slate-300"><b>Tienda:</b> ${s.donde_se_compro}</p>` : ''}
        ${s.precio_compra !== null && s.precio_compra !== '' ? `<p class="text-slate-700 dark:text-slate-300"><b>Precio:</b> $${Number(s.precio_compra).toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>` : ''}
        ${s.comprado_por ? `<p class="text-slate-700 dark:text-slate-300"><b>Compró:</b> ${s.comprado_por}</p>` : ''}
        ${s.notas_compra ? `<p class="text-slate-600 dark:text-slate-400 italic">"${s.notas_compra}"</p>` : ''}
        ${s.foto_compra_url ? `<a href="${s.foto_compra_url}" target="_blank" class="inline-flex items-center gap-1.5 mt-1.5 text-emerald-700 dark:text-emerald-400 font-bold hover:underline"><i class="fa-solid fa-image"></i>Ver foto de compra / factura</a>` : ''}
      </div>
    ` : (s.notas_compra ? `<p class="mt-2 text-xs text-slate-500 italic"><i class="fa-solid fa-comment-dots mr-1"></i>${s.notas_compra}</p>` : '');

    const descripcionFormateada = String(s.descripcion || '').replace(/\n/g, '<br>');

    return `
      <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm flex flex-col hover:shadow-md transition">
        ${s.foto_solicitud_url ? `
          <div class="relative h-40 bg-slate-100 dark:bg-slate-800 cursor-pointer" onclick="window.open('${s.foto_solicitud_url}', '_blank')">
            <img src="${s.foto_solicitud_url}" class="w-full h-full object-cover" />
            <span class="absolute bottom-2 right-2 px-2 py-0.5 text-[10px] bg-black/60 text-white rounded-md"><i class="fa-solid fa-expand mr-1"></i>Ampliar</span>
          </div>
        ` : ''}
        <div class="p-4 flex-1 flex flex-col">
          <div class="flex items-center justify-between gap-2 mb-2">
            <span class="px-2.5 py-0.5 text-xs font-bold rounded-full ${est.clase}">
              <i class="fa-solid ${est.icono} mr-1"></i>${est.label}
            </span>
            <span class="text-[11px] text-slate-400">${fechaCreacion}</span>
          </div>

          ${codObra ? `
            <div class="mb-2">
              <button onclick="seleccionarCodigoObra('${codObra}')" title="Filtrar todas las solicitudes de esta obra"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#0b2d71]/10 dark:bg-[#00a8e8]/15 text-[#0b2d71] dark:text-[#00a8e8] font-mono text-[11px] font-bold hover:bg-[#0b2d71] hover:text-white transition">
                <i class="fa-solid fa-hashtag text-[10px]"></i>${codObra}
              </button>
            </div>
          ` : ''}

          <div class="font-bold text-slate-800 dark:text-white leading-snug text-sm">${descripcionFormateada}</div>

          <div class="mt-2.5 flex flex-wrap gap-2 text-xs">
            <span class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200">
              Cant: ${Number(s.cantidad)} ${s.unidad || 'Unid'}
            </span>
            <span class="px-2 py-1 rounded-lg font-semibold ${esUrgente ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400' : 'bg-blue-50 dark:bg-blue-950/60 text-[#0b2d71] dark:text-[#00a8e8]'}">
              <i class="fa-regular fa-clock mr-1"></i>${s.tiempo_requerido}${s.fecha_limite ? ' • ' + s.fecha_limite : ''}
            </span>
          </div>

          <div class="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1">
            <p><i class="fa-solid fa-helmet-safety text-[#00a8e8] w-4"></i><b>Obra:</b> ${s.obra}</p>
            <p><i class="fa-solid fa-user text-slate-400 w-4"></i><b>Solicita:</b> ${s.solicitante}</p>
            ${s.notas_solicitud ? `<p class="text-slate-500 dark:text-slate-400"><i class="fa-solid fa-note-sticky text-slate-400 w-4"></i>${s.notas_solicitud}</p>` : ''}
          </div>

          ${bloqueCompra}

          <div class="mt-auto pt-4 flex gap-2">
            <button onclick="abrirModalGestionCompra('${s.id}')" class="flex-1 py-2 text-xs font-bold bg-[#0b2d71] hover:bg-[#071d4a] dark:bg-[#00a8e8] dark:hover:bg-sky-500 text-white rounded-xl transition shadow-sm">
              <i class="fa-solid fa-check-to-slot mr-1"></i>Gestionar / Comprar
            </button>
            <button onclick="abrirModalSolicitud('${s.id}')" class="px-3 py-2 text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition" title="Editar solicitud">
              <i class="fa-solid fa-pen"></i>
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// =========================================================
// FILAS DINÁMICAS DE PRODUCTOS EN SOLICITUD
// =========================================================
function agregarFilaItemSolicitud(cantidad = 1, unidad = 'Unidad', descripcion = '') {
  const cont = document.getElementById('lista-items-solicitud');
  if (!cont) return;

  const fila = document.createElement('div');
  fila.className = 'fila-item-sol flex items-center gap-2 bg-slate-50 dark:bg-slate-800/60 p-2 rounded-xl border border-slate-200 dark:border-slate-700';
  fila.innerHTML = `
    <input type="number" step="any" min="0.01" value="${cantidad}" placeholder="Cant" class="item-cant w-16 px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-white font-bold text-center" required />
    <input type="text" value="${String(unidad).replace(/"/g, '&quot;')}" placeholder="Unidad" class="item-unidad w-24 px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-white" />
    <input type="text" value="${String(descripcion).replace(/"/g, '&quot;')}" placeholder="Descripción del material..." class="item-desc flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-white" required />
    <button type="button" onclick="this.parentElement.remove()" class="px-2 py-1.5 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg" title="Quitar">
      <i class="fa-solid fa-trash"></i>
    </button>
  `;
  cont.appendChild(fila);
}

function parsearLineasGuardadas(descripcion, cantidadFallback, unidadFallback) {
  const lineas = String(descripcion || '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  if (lineas.length <= 1) {
    return [{
      cantidad: cantidadFallback || 1,
      unidad: unidadFallback || 'Unidad',
      descripcion: descripcion || ''
    }];
  }

  return lineas.map(linea => {
    const limpia = linea.replace(/^[•\-*]\s*/, '');
    const match = limpia.match(/^(\d+(?:[.,]\d+)?)\s+([^\s—–-]+)\s*[—–-]\s*(.+)$/);
    if (match) {
      return {
        cantidad: parseFloat(match[1].replace(',', '.')) || 1,
        unidad: match[2],
        descripcion: match[3]
      };
    }
    return { cantidad: 1, unidad: 'Unidad', descripcion: limpia };
  });
}

function abrirModalSolicitud(id = null, codigoPrefill = '', obraPrefill = '') {
  document.getElementById('form-solicitud').reset();
  document.getElementById('sol-id').value = '';
  document.getElementById('sol-foto-actual').value = '';
  document.getElementById('preview-foto-sol').src = 'https://placehold.co/120x120/e2e8f0/64748b?text=Foto+Ref';
  document.getElementById('btn-eliminar-sol').classList.add('hidden');
  document.getElementById('modal-solicitud-titulo').textContent = 'Nueva Solicitud de Compra';

  const textoIa = document.getElementById('sol-texto-ia');
  if (textoIa) textoIa.value = '';

  const contItems = document.getElementById('lista-items-solicitud');
  if (contItems) contItems.innerHTML = '';

  if (id) {
    const s = solicitudes.find(x => x.id === id);
    if (!s) return;
    document.getElementById('modal-solicitud-titulo').textContent = 'Editar Solicitud';
    document.getElementById('sol-id').value = s.id;
    const codInput = document.getElementById('sol-codigo-obra');
    if (codInput) codInput.value = s.codigo_obra || '';
    document.getElementById('sol-tiempo').value = s.tiempo_requerido || '24 a 48 horas';
    document.getElementById('sol-fecha-limite').value = s.fecha_limite || '';
    document.getElementById('sol-obra').value = s.obra || '';
    document.getElementById('sol-solicitante').value = s.solicitante || '';
    document.getElementById('sol-notas').value = s.notas_solicitud || '';
    document.getElementById('sol-foto-actual').value = s.foto_solicitud_url || '';
    if (s.foto_solicitud_url) document.getElementById('preview-foto-sol').src = s.foto_solicitud_url;
    document.getElementById('btn-eliminar-sol').classList.remove('hidden');

    const items = parsearLineasGuardadas(s.descripcion, s.cantidad, s.unidad);
    items.forEach(it => agregarFilaItemSolicitud(it.cantidad, it.unidad, it.descripcion));
  } else {
    const codInput = document.getElementById('sol-codigo-obra');
    if (codInput && codigoPrefill) codInput.value = codigoPrefill;
    if (obraPrefill) document.getElementById('sol-obra').value = obraPrefill;
    agregarFilaItemSolicitud(1, 'Unidad', '');
  }

  document.getElementById('modal-solicitud').classList.remove('hidden');
}

function cerrarModalSolicitud() {
  document.getElementById('modal-solicitud').classList.add('hidden');
}

document.getElementById('form-solicitud').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('btn-guardar-sol');
  btn.disabled = true;
  btn.textContent = 'Enviando...';

  try {
    const filas = [...document.querySelectorAll('#lista-items-solicitud .fila-item-sol')];
    const items = filas.map(f => ({
      cantidad: parseFloat(f.querySelector('.item-cant').value) || 1,
      unidad: f.querySelector('.item-unidad').value.trim() || 'Unidad',
      descripcion: f.querySelector('.item-desc').value.trim()
    })).filter(i => i.descripcion !== '');

    if (items.length === 0) {
      throw new Error('Agrega al menos un material a la solicitud.');
    }

    const descripcionCompleta = items.length === 1
      ? items[0].descripcion
      : items.map(i => `• ${i.cantidad} ${i.unidad} — ${i.descripcion}`).join('\n');

    const id = document.getElementById('sol-id').value;
    let fotoUrl = document.getElementById('sol-foto-actual').value || null;
    const archivo = document.getElementById('sol-foto').files[0];
    if (archivo) fotoUrl = await subirFotoStorage(archivo, 'sol');

    const codigoObraVal = (document.getElementById('sol-codigo-obra')?.value || '').trim().toUpperCase();

    const datos = {
      codigo_obra: codigoObraVal || null,
      descripcion: descripcionCompleta,
      cantidad: items.length === 1 ? items[0].cantidad : items.length,
      unidad: items.length === 1 ? items[0].unidad : 'Ítems',
      tiempo_requerido: document.getElementById('sol-tiempo').value,
      fecha_limite: document.getElementById('sol-fecha-limite').value || null,
      obra: document.getElementById('sol-obra').value.trim(),
      solicitante: document.getElementById('sol-solicitante').value.trim(),
      notas_solicitud: document.getElementById('sol-notas').value.trim() || null,
      foto_solicitud_url: fotoUrl,
      usuario_email: usuarioActual?.email || null,
      updated_at: new Date().toISOString()
    };

    if (id) {
      const { error } = await supabaseClient.from('solicitudes_compra').update(datos).eq('id', id);
      if (error) throw error;
    } else {
      const { error } = await supabaseClient.from('solicitudes_compra').insert([datos]);
      if (error) throw error;
    }

    cerrarModalSolicitud();
    await cargarSolicitudes();
  } catch (err) {
    alert('Error al guardar solicitud: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Enviar';
  }
});

async function eliminarSolicitud() {
  const id = document.getElementById('sol-id').value;
  if (!id || !confirm('¿Seguro que deseas eliminar esta solicitud?')) return;
  const { error } = await supabaseClient.from('solicitudes_compra').delete().eq('id', id);
  if (error) return alert('Error al eliminar: ' + error.message);
  cerrarModalSolicitud();
  cargarSolicitudes();
}

function abrirModalGestionCompra(id) {
  const s = solicitudes.find(x => x.id === id);
  if (!s) return;

  document.getElementById('form-gestion-compra').reset();
  document.getElementById('gest-id').value = s.id;
  document.getElementById('gest-foto-actual').value = s.foto_compra_url || '';
  document.getElementById('gest-resumen').innerHTML = `
    ${s.codigo_obra ? `<span class="inline-block mb-1 px-2 py-0.5 rounded-md bg-[#0b2d71] text-white font-mono text-[10px] font-bold">#${s.codigo_obra}</span>` : ''}
    <p class="font-bold text-slate-800 dark:text-white">${String(s.descripcion || '').replace(/\n/g, '<br>')}</p>
    <p class="text-xs text-slate-500 dark:text-slate-400 mt-1"><b>Cant:</b> ${s.cantidad} ${s.unidad} • <b>Obra:</b> ${s.obra} • <b>Solicita:</b> ${s.solicitante}</p>
  `;
  document.getElementById('gest-estado').value = s.estado || 'PENDIENTE';
  document.getElementById('gest-donde').value = s.donde_se_compro || '';
  document.getElementById('gest-precio').value = s.precio_compra ?? '';
  document.getElementById('gest-comprador').value = s.comprado_por || '';
  document.getElementById('gest-notas').value = s.notas_compra || '';
  document.getElementById('preview-foto-compra').src = s.foto_compra_url || 'https://placehold.co/120x120/e2e8f0/64748b?text=Factura';

  document.getElementById('modal-gestion-compra').classList.remove('hidden');
}

function cerrarModalGestionCompra() {
  document.getElementById('modal-gestion-compra').classList.add('hidden');
}

document.getElementById('form-gestion-compra').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('btn-guardar-gestion');
  btn.disabled = true;
  btn.textContent = 'Guardando...';

  try {
    const id = document.getElementById('gest-id').value;
    let fotoCompraUrl = document.getElementById('gest-foto-actual').value || null;
    const archivo = document.getElementById('gest-foto').files[0];
    if (archivo) fotoCompraUrl = await subirFotoStorage(archivo, 'compra');

    const estado = document.getElementById('gest-estado').value;
    const precioVal = document.getElementById('gest-precio').value;

    const datos = {
      estado,
      donde_se_compro: document.getElementById('gest-donde').value.trim() || null,
      precio_compra: precioVal === '' ? null : parseFloat(precioVal),
      comprado_por: document.getElementById('gest-comprador').value.trim() || null,
      notas_compra: document.getElementById('gest-notas').value.trim() || null,
      foto_compra_url: fotoCompraUrl,
      fecha_compra: (estado === 'COMPRADO' || estado === 'ENTREGADO') ? new Date().toISOString() : null,
      updated_at: new Date().toISOString()
    };

    const { error } = await supabaseClient.from('solicitudes_compra').update(datos).eq('id', id);
    if (error) throw error;

    cerrarModalGestionCompra();
    await cargarSolicitudes();
  } catch (err) {
    alert('Error al guardar seguimiento: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar';
  }
});

// =========================================================
// AUTOCOMPLETAR CON IA (GEMINI VÍA VERCEL)
// =========================================================
async function analizarFotoConIA(tipo) {
  const inputId = tipo === 'factura' ? 'gest-foto' : 'prod-foto';
  const btnId = tipo === 'factura' ? 'btn-ia-factura' : 'btn-ia-producto';
  const archivo = document.getElementById(inputId).files[0];

  if (!archivo) {
    return alert('Primero selecciona o toma una foto para que la IA pueda analizarla.');
  }

  const btn = document.getElementById(btnId);
  const textoOriginal = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Analizando foto...';

  try {
    const imagenBase64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(archivo);
    });

    const resp = await fetch('/api/analizar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imagenBase64, mimeType: archivo.type, tipo })
    });

    const datos = await resp.json();
    if (!resp.ok) throw new Error(datos.error || 'No se pudo analizar la imagen');

    if (tipo === 'factura') {
      if (datos.donde_se_compro) document.getElementById('gest-donde').value = datos.donde_se_compro;
      if (datos.precio_compra !== null && datos.precio_compra !== undefined) document.getElementById('gest-precio').value = datos.precio_compra;
      if (datos.notas_compra) document.getElementById('gest-notas').value = datos.notas_compra;
    } else {
      if (datos.nombre) document.getElementById('prod-nombre').value = datos.nombre;
      if (datos.codigo) document.getElementById('prod-codigo').value = datos.codigo;
      if (datos.categoria) document.getElementById('prod-categoria').value = datos.categoria;
      if (datos.marca) document.getElementById('prod-marca').value = datos.marca;
      if (datos.descripcion) document.getElementById('prod-descripcion').value = datos.descripcion;
    }
  } catch (err) {
    alert('Error al analizar con IA: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = textoOriginal;
  }
}

async function analizarTextoSolicitudIA() {
  const textarea = document.getElementById('sol-texto-ia');
  const texto = (textarea?.value || '').trim();
  if (!texto) {
    return alert('Primero pega el mensaje de WhatsApp en el recuadro.');
  }

  const btn = document.getElementById('btn-ia-texto-sol');
  const textoOriginal = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Ordenando...';

  try {
    const resp = await fetch('/api/analizar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo: 'texto_solicitud', texto })
    });

    const datos = await resp.json();
    if (!resp.ok) throw new Error(datos.error || 'No se pudo analizar el mensaje');

    const codInput = document.getElementById('sol-codigo-obra');
    if (codInput && datos.codigo_obra) codInput.value = String(datos.codigo_obra).trim().toUpperCase();
    if (datos.obra) document.getElementById('sol-obra').value = datos.obra;
    if (datos.solicitante) document.getElementById('sol-solicitante').value = datos.solicitante;
    if (datos.notas || datos.notas_solicitud) document.getElementById('sol-notas').value = datos.notas || datos.notas_solicitud;
    if (datos.fecha_limite) document.getElementById('sol-fecha-limite').value = datos.fecha_limite;

    const tiempoIA = datos.tiempo || datos.tiempo_requerido || '';
    if (tiempoIA) {
      const sel = document.getElementById('sol-tiempo');
      if (sel) {
        const opt = [...sel.options].find(o => o.value.toLowerCase() === tiempoIA.toLowerCase()) ||
          [...sel.options].find(o => o.value.toLowerCase().includes(tiempoIA.toLowerCase().split(' ')[0]));
        if (opt) sel.value = opt.value;
      }
    }

    const cont = document.getElementById('lista-items-solicitud');
    if (cont && Array.isArray(datos.items) && datos.items.length > 0) {
      cont.innerHTML = '';
      datos.items.forEach(item => {
        agregarFilaItemSolicitud(item.cantidad || 1, item.unidad || 'Unidad', item.nombre || item.descripcion || '');
      });
    }
  } catch (err) {
    alert('Error al ordenar con IA: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = textoOriginal;
  }
}

iniciarApp();