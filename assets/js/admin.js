const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rp = v => 'Rp ' + Number(v).toLocaleString('id-ID');
const num = v => Number(v).toLocaleString('id-ID');
const today = () => new Date().toLocaleDateString('sv-SE');
const pesan = e => alert(e.message + Object.entries(e.errors || {}).map(([k, v]) => `\n${k}: ${v}`).join(''));
let user;

// Field: [nama, label, tipe, pilihan, opsional]
function form(el, title, fields, save, data = {}) {
  const opts = (o, val) => o.map(([v, t]) => `<option value="${esc(v)}" ${v == val ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const line = o => `<div class="d-flex gap-2 mb-2 line"><select class="form-select">${opts(o)}</select><input class="form-control" type="number" step="any" min="0.001" placeholder="Jumlah"><button type="button" class="btn btn-outline-secondary hapus">×</button></div>`;
  el.innerHTML = `<form class="box mb-4"><h2 class="h4">${title}</h2><div class="row g-3">${fields.map(([n, l, t = 'text', o, opt]) => {
    if (t === 'lines') return `<div class="col-12"><b>${l}</b><div data-lines="${n}">${line(o)}</div><button type="button" class="btn btn-outline-secondary tambah">+ Baris</button></div>`;
    const v = data[n] ?? (t === 'date' ? today() : '');
    return `<label class="col-md-4">${l}${t === 'select'
      ? `<select class="form-select" name="${n}">${opts(opt ? [['', '-'], ...o] : o, v)}</select>`
      : `<input class="form-control" name="${n}" type="${t}" step="any" value="${esc(v)}" ${opt ? '' : 'required'}>`}</label>`;
  }).join('')}</div><button class="btn btn-red mt-3">Simpan</button></form>`;
  const f = el.querySelector('form');
  let key = API.newKey();
  f.onclick = e => {
    const b = e.target;
    if (b.classList.contains('tambah')) b.previousElementSibling.insertAdjacentHTML('beforeend', line(fields.find(x => x[0] === b.previousElementSibling.dataset.lines)[3]));
    if (b.classList.contains('hapus') && b.closest('[data-lines]').children.length > 1) b.parentElement.remove();
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(f));
    f.querySelectorAll('[data-lines]').forEach(box => {
      const id = box.dataset.lines === 'bahan' ? 'bahan_id' : 'produk_id';
      body[box.dataset.lines] = [...box.children].map(r => ({ [id]: r.children[0].value, jumlah: r.children[1].value }));
    });
    const btn = f.querySelector('.btn-red');
    btn.disabled = true;
    try { await save(body, key); if (current && f.isConnected) show(current); }
    catch (err) { pesan(err); btn.disabled = false; }
  };
}

function table(el, cols, data, actions = []) {
  el.innerHTML = `<div class="table-responsive"><table class="table table-striped bg-white"><thead><tr>${cols.map(c => `<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>${data.map((r, i) =>
    `<tr>${cols.map(([k, , f]) => `<td>${esc(f ? f(r[k]) : r[k])}</td>`).join('')}<td class="text-nowrap">${actions.map((a, j) => !a[2] || a[2](r)
      ? `<button class="btn btn-sm btn-outline-secondary me-1" data-i="${i}" data-a="${j}">${a[0]}</button>` : '').join('')}</td></tr>`).join('') || `<tr><td colspan="9">Belum ada data</td></tr>`}</tbody></table></div>`;
  el.onclick = async e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    try { await actions[b.dataset.a][1](data[b.dataset.i]); } catch (err) { pesan(err); }
  };
}

async function crud(api, title, cols, fields, extra = [], editable) {
  const f = $('#f');
  const tambah = () => form(f, 'Tambah ' + title, fields, (b, k) => API.post(api, b, k));
  tambah();
  table($('#t'), cols, await API.get(api), [
    ['Ubah', r => { form(f, 'Ubah ' + title, fields.filter(x => x[0] !== 'stok'), b => API.put(`${api}?id=${r.id}`, b), r); f.scrollIntoView(); }, editable],
    ['Hapus', async r => { if (confirm('Hapus data ini?')) { await API.del(`${api}?id=${r.id}`); show(current); } }, editable],
    ...extra
  ]);
}
const sesuaikan = api => ['Sesuaikan stok', async r => {
  const jumlah = prompt(`Stok ${r.nama}: ${r.stok}. Tambah/kurangi (contoh -2):`);
  if (!jumlah) return;
  const keterangan = prompt('Alasan penyesuaian:');
  if (!keterangan) return;
  await API.post(api + '?action=penyesuaian', { id: r.id, jumlah, keterangan });
  show(current);
}];
const batal = (api, boleh) => ['Batalkan', async r => {
  if (confirm(`Batalkan transaksi #${r.id}?`)) { await API.del(`${api}?id=${r.id}`); show(current); }
}, r => boleh && r.status === 'selesai'];
const pilih = async (api, label = r => r.nama) => (await API.get(api)).map(r => [r.id, label(r)]);
const cards = o => `<div class="row g-3 mb-4">${Object.entries(o).map(([k, v]) => `<div class="col-6 col-md-3"><div class="box h-100"><small>${k.replace(/_/g, ' ').toUpperCase()}</small><div class="fs-5 fw-bold">${rp(v)}</div></div></div>`).join('')}</div>`;

const PAGES = {
  Dashboard: async () => {
    const d = await API.get('dashboard.php'), g = d.grafik;
    const max = Math.max(1, ...g.pemasukan, ...g.pengeluaran);
    const bar = (v, c) => `<div style="height:14px;width:${v / max * 100}%;background:var(${c})" title="${rp(v)}"></div>`;
    const menipis = [...d.stok_menipis.produk, ...d.stok_menipis.bahan_baku];
    $('#f').innerHTML = `<h2>Bulan ini</h2>${cards(d.bulan_ini)}<div class="box mb-4"><h2 class="h4">7 hari terakhir</h2><p class="small">Merah: pemasukan, emas: pengeluaran</p>${g.labels.map((l, i) => `<small>${l}</small>${bar(g.pemasukan[i], '--red')}${bar(g.pengeluaran[i], '--gold')}`).join('')}</div><h2 class="h4">Stok menipis</h2><p>${menipis.map(x => `${esc(x.nama)} (${num(x.stok)})`).join(', ') || 'Tidak ada'}</p><h2 class="h4">Produk terlaris</h2>`;
    table($('#t'), [['nama', 'Produk'], ['jumlah', 'Terjual', num], ['total', 'Total', rp]], d.produk_terlaris);
  },
  Produk: async () => crud('produk.php', 'produk',
    [['nama', 'Nama'], ['kategori', 'Kategori'], ['harga_jual', 'Harga jual', rp], ['stok', 'Stok', num]],
    [['kategori_id', 'Kategori', 'select', await pilih('kategori.php')], ['nama', 'Nama'], ['harga_jual', 'Harga jual', 'number'], ['stok', 'Stok awal', 'number', 0, true], ['stok_minimum', 'Stok minimum', 'number', 0, true]],
    [sesuaikan('produk.php')]),
  Kategori: () => crud('kategori.php', 'kategori', [['nama', 'Nama']], [['nama', 'Nama']]),
  'Bahan Baku': () => crud('bahan_baku.php', 'bahan baku',
    [['nama', 'Nama'], ['satuan', 'Satuan'], ['harga', 'Harga/satuan', rp], ['stok', 'Stok', num]],
    [['nama', 'Nama'], ['satuan', 'Satuan', 'select', ['kg', 'gram', 'liter', 'ml', 'pcs', 'butir', 'pak'].map(x => [x, x])], ['harga', 'Harga/satuan', 'number'], ['stok', 'Stok awal', 'number', 0, true], ['stok_minimum', 'Stok minimum', 'number', 0, true]],
    [sesuaikan('bahan_baku.php')]),
  Produksi: async () => {
    const produk = await pilih('produk.php'), bahan = await pilih('bahan_baku.php', r => `${r.nama} (${num(r.stok)} ${r.satuan})`);
    if (produk.length && bahan.length) form($('#f'), 'Catat produksi', [['produk_id', 'Produk', 'select', produk], ['tanggal', 'Tanggal', 'date'], ['jumlah_hasil', 'Jumlah hasil', 'number'], ['catatan', 'Catatan', 'text', 0, true], ['bahan', 'Bahan yang dipakai', 'lines', bahan]], (b, k) => API.post('produksi.php', b, k));
    else $('#f').innerHTML = '<p>Isi data Produk dan Bahan Baku terlebih dahulu.</p>';
    table($('#t'), [['tanggal', 'Tanggal'], ['produk', 'Produk'], ['jumlah_hasil', 'Hasil', num], ['total_biaya', 'Biaya bahan', rp], ['status', 'Status']], await API.get('produksi.php'), [batal('produksi.php', true)]);
  },
  Penjualan: async () => {
    const produk = await pilih('produk.php', r => `${r.nama} - ${rp(r.harga_jual)} (stok ${num(r.stok)})`);
    if (produk.length) form($('#f'), 'Transaksi penjualan', [['tanggal', 'Tanggal', 'date'], ['pelanggan', 'Pelanggan', 'text', 0, true], ['dibayar', 'Uang dibayar', 'number'], ['items', 'Produk dibeli', 'lines', produk]],
      async (b, k) => { const h = await API.post('penjualan.php', b, k); alert(`Total ${rp(h.total)}\nKembalian ${rp(h.kembalian)}`); });
    else $('#f').innerHTML = '<p>Belum ada produk.</p>';
    table($('#t'), [['id', 'No'], ['tanggal', 'Tanggal'], ['pelanggan', 'Pelanggan'], ['total', 'Total', rp], ['status', 'Status']], await API.get('penjualan.php'), [batal('penjualan.php', user.role === 'admin')]);
  },
  Pemasukan: () => crud('pemasukan.php', 'pemasukan', [['tanggal', 'Tanggal'], ['jenis', 'Jenis'], ['sumber', 'Sumber'], ['nominal', 'Nominal', rp]],
    [['tanggal', 'Tanggal', 'date'], ['jenis', 'Jenis', 'select', [['lain', 'Lain-lain'], ['modal', 'Modal']]], ['sumber', 'Sumber'], ['nominal', 'Nominal', 'number']], [], r => !r.penjualan_id),
  Pengeluaran: async () => crud('pengeluaran.php', 'pengeluaran', [['tanggal', 'Tanggal'], ['jenis', 'Jenis'], ['keterangan', 'Keterangan'], ['nominal', 'Nominal', rp]],
    [['tanggal', 'Tanggal', 'date'], ['jenis', 'Jenis', 'select', [['operasional', 'Biaya operasional'], ['bahan_baku', 'Pembelian bahan baku']]], ['keterangan', 'Keterangan'], ['nominal', 'Total nominal', 'number'],
      ['bahan_id', 'Bahan (jika pembelian)', 'select', await pilih('bahan_baku.php'), true], ['jumlah_bahan', 'Jumlah bahan (jika pembelian)', 'number', 0, true]]),
  Keuangan: async () => { $('#f').innerHTML = cards(await API.get('keuangan.php')); },
  Laporan: async (periode = 'harian', tanggal = today()) => {
    const d = await API.get(`laporan.php?periode=${periode}&tanggal=${tanggal}`);
    $('#f').innerHTML = `<form class="d-flex flex-wrap gap-2 mb-3"><select class="form-select w-auto">${['harian', 'mingguan', 'bulanan'].map(p => `<option ${p === periode ? 'selected' : ''}>${p}</option>`).join('')}</select><input type="date" class="form-control w-auto" value="${tanggal}" required><button class="btn btn-red">Tampilkan</button><button type="button" class="btn btn-gold" onclick="print()">Cetak</button></form><p>${d.periode.dari} s.d. ${d.periode.sampai}</p>${cards(d.ringkasan)}`;
    const tgl = v => new Date(v + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    $('#f').insertAdjacentHTML('afterbegin', `<div class="cetak"><div class="kop"><img src="assets/img/logo.png" alt=""><div><h1>SARI NIKMAT COOKIES &amp; BREAD</h1><p>Produksi Kue Kering &middot; Terima Pesanan Roti Undangan</p><p>Sumpiuh, Banyumas &middot; WhatsApp 085888249832</p></div></div><div class="judul"><h2>Laporan Keuangan ${periode}</h2><span>Periode: ${tgl(d.periode.dari)}${d.periode.dari === d.periode.sampai ? '' : ' - ' + tgl(d.periode.sampai)}</span></div></div>`);
    $('#f form').onsubmit = e => { e.preventDefault(); PAGES.Laporan(e.target[0].value, e.target[1].value).catch(pesan); };
    table($('#t'), [['tanggal', 'Tanggal'], ['tipe', 'Tipe'], ['keterangan', 'Keterangan'], ['nominal', 'Nominal', rp]], d.transaksi);
    $('#t').insertAdjacentHTML('beforeend', `<div class="cetak ttd">Sumpiuh, ${tgl(today())}<br>Pemilik,<div class="garis">(Nama &amp; tanda tangan)</div></div>`);
  },
  Pengguna: async () => {
    const ubah = async (r, role, aktif) => { await API.put('auth.php?action=users&id=' + r.id, { role, aktif }); show(current); };
    table($('#t'), [['nama', 'Nama'], ['username', 'Username'], ['role', 'Peran'], ['aktif', 'Aktif', v => v ? 'Ya' : 'Tidak']], await API.get('auth.php?action=users'), [
      ['Aktif/nonaktif', r => ubah(r, r.role, r.aktif ? 0 : 1), r => r.id !== user.id],
      ['Ganti peran', r => ubah(r, r.role === 'admin' ? 'kasir' : 'admin', r.aktif), r => r.id !== user.id]]);
  }
};

let current;
async function show(name) {
  current = name;
  $('#view').innerHTML = '<div id="f"></div><div id="t"></div>';
  document.querySelectorAll('#menu button').forEach(b => b.className = 'btn ' + (b.textContent === name ? 'btn-red' : 'btn-outline-secondary'));
  try { await PAGES[name](); } catch (e) { pesan(e); }
}

function login(daftar = false) {
  $('#menu').innerHTML = $('#who').innerHTML = '';
  $('#view').innerHTML = '<div id="f" class="mx-auto" style="max-width:60rem"></div><button class="btn btn-outline-secondary" id="ganti"></button>';
  current = null;
  form($('#f'), daftar ? 'Daftar akun' : 'Masuk', [...(daftar ? [['nama', 'Nama']] : []), ['username', 'Username'], ['password', 'Password', 'password']], async b => {
    if (daftar) { await API.register(b); alert('Pendaftaran berhasil. Silakan masuk.'); login(); }
    else { await API.login(b); await start(); }
  });
  $('#ganti').textContent = daftar ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar';
  $('#ganti').onclick = () => login(!daftar);
}

async function start() {
  try { user = (await API.me()).user; } catch (e) { login(); if (e.status !== 401) pesan(e); return; }
  const menu = user.role === 'admin' ? Object.keys(PAGES) : ['Penjualan'];
  $('#menu').innerHTML = menu.map(m => `<button>${m}</button>`).join('');
  $('#menu').onclick = e => e.target.tagName === 'BUTTON' && show(e.target.textContent);
  $('#who').innerHTML = `${esc(user.nama)} <button class="btn btn-outline-secondary ms-2">Keluar</button>`;
  $('#who button').onclick = async () => { try { await API.logout(); login(); } catch (e) { pesan(e); } };
  current = menu[0];
  show(current);
}
start();
