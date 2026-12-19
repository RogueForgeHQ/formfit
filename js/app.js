import { loadPresets, byteWindow, targetSize } from './presets.js';
import { loadBitmap, makeCanvas, drawCropped, drawFit, fitSize, overflow, encodeImage, encodePdf } from './imaging.js';

const $ = (id) => document.getElementById(id);

const I18N = {
  en: {
    tagline: 'Fit photos, signatures and scans to portal upload rules. Offline.',
    privacy: '🔒 Everything happens on your device. Your files are never uploaded anywhere.',
    step1: 'What does the form ask for?', choose_preset: 'Choose a preset',
    step2: 'Add your file', step3: 'Get the fixed file',
    drop_hint: 'Tap to choose a photo or scan, or drop it here',
    drop_hint_multi: 'Tap to choose one or more scan photos (they become pages of one PDF)',
    drag_hint: 'Drag the image to position it. Use the slider to zoom.',
    zoom: 'Zoom', grayscale: 'Black & white (makes text scans much smaller)',
    make: 'Fix my file', working: 'Working…', download: 'Download',
    custom: 'Custom rules…', cat_photo: 'Photos', cat_signature: 'Signatures', cat_document: 'Documents',
    out_format: 'Output format', min_kb: 'Min size (KB)', max_kb: 'Max size (KB)',
    px_w: 'Width (px, optional)', px_h: 'Height (px, optional)',
    custom_hint: 'Copy the numbers from the portal. Leave width/height empty for a document that should only be shrunk.',
    unverified: 'Template preset: not verified against a specific portal. Always compare with the rules on your form.',
    verified_on: 'Last verified:',
    r_size: 'Size', r_dims: 'Dimensions', r_pages: 'Pages', r_within: 'within the allowed range',
    r_outside: 'outside the allowed range', r_meta: 'All metadata removed (location, camera, date)',
    r_padded: 'Padded with an invisible comment block to reach the minimum size',
    r_scaled: 'Resolution was reduced to fit the size limit',
    r_belowmin: 'The PDF is smaller than the minimum size; add a larger scan if the portal enforces it',
    r_fail: 'Could not reach the size limit. Try a smaller source image or ask for a higher limit.',
    err_load: 'Could not read this file. Use a JPG or PNG (iPhone HEIC photos: export as JPG first).',
    err_rules: 'Enter at least the maximum size in KB.',
    footer: 'Free and open source (MIT). Presets are written by the community.',
    file_ok: (n) => `${n} file(s) ready`,
    kb: 'KB', px: 'px',
  },
  ar: {
    tagline: 'اضبط الصور والتواقيع والمستندات المصوّرة على شروط رفع المواقع. بدون إنترنت.',
    privacy: '🔒 كل شيء يتم على جهازك. ملفاتك لا تُرفع إلى أي مكان.',
    step1: 'ماذا يطلب النموذج؟', choose_preset: 'اختر قالبًا',
    step2: 'أضف ملفك', step3: 'احصل على الملف المعدّل',
    drop_hint: 'اضغط لاختيار صورة أو مستند ممسوح، أو أفلته هنا',
    drop_hint_multi: 'اضغط لاختيار صورة أو أكثر (تصبح صفحات في ملف PDF واحد)',
    drag_hint: 'اسحب الصورة لضبط موضعها، وغيّر التكبير بالشريط.',
    zoom: 'تكبير', grayscale: 'أبيض وأسود (يصغّر حجم المستندات النصية كثيرًا)',
    make: 'عدّل ملفي', working: 'جارٍ العمل…', download: 'تنزيل',
    custom: 'شروط مخصصة…', cat_photo: 'صور شخصية', cat_signature: 'توقيعات', cat_document: 'مستندات',
    out_format: 'صيغة الإخراج', min_kb: 'الحد الأدنى (KB)', max_kb: 'الحد الأقصى (KB)',
    px_w: 'العرض (بكسل، اختياري)', px_h: 'الارتفاع (بكسل، اختياري)',
    custom_hint: 'انسخ الأرقام من الموقع. اترك العرض والارتفاع فارغين إذا كان المطلوب تصغير الحجم فقط.',
    unverified: 'هذا قالب عام لم يُتحقق منه مع موقع معيّن. قارنه دائمًا بالشروط المكتوبة في النموذج.',
    verified_on: 'آخر تحقق:',
    r_size: 'الحجم', r_dims: 'الأبعاد', r_pages: 'الصفحات', r_within: 'ضمن المدى المسموح',
    r_outside: 'خارج المدى المسموح', r_meta: 'حُذفت كل البيانات الوصفية (الموقع والكاميرا والتاريخ)',
    r_padded: 'أُضيفت كتلة تعليق غير مرئية للوصول إلى الحد الأدنى للحجم',
    r_scaled: 'خُفضت الدقة ليناسب الحجم الحد المسموح',
    r_belowmin: 'ملف PDF أصغر من الحد الأدنى؛ أضف مسحًا أكبر إن كان الموقع يشترط ذلك',
    r_fail: 'تعذّر الوصول إلى الحد المطلوب. جرّب صورة مصدر أصغر أو حدًّا أعلى.',
    err_load: 'تعذّرت قراءة الملف. استخدم JPG أو PNG (صور HEIC من آيفون: صدّرها JPG أولًا).',
    err_rules: 'أدخل الحد الأقصى للحجم بالكيلوبايت على الأقل.',
    footer: 'مجاني ومفتوح المصدر (MIT). القوالب يكتبها المجتمع.',
    file_ok: (n) => `${n} ملف جاهز`,
    kb: 'KB', px: 'px',
  },
};

const state = {
  lang: 'en', presets: [], bitmaps: [], zoom: 1, panX: 0.5, panY: 0.5, url: null,
  last: null,      // last result, re-rendered when the language changes
  fileCount: 0,    // number of loaded files, same reason
};

state.lang = (navigator.language || '').startsWith('ar') ? 'ar' : 'en';
try { const saved = localStorage.getItem('formfit-lang'); if (saved === 'ar' || saved === 'en') state.lang = saved; } catch { /* ignore */ }

const t = (k, ...a) => { const v = I18N[state.lang][k] ?? I18N.en[k]; return typeof v === 'function' ? v(...a) : v; };

function applyLang() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  $('lang').textContent = state.lang === 'ar' ? 'English' : 'العربية';
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  buildPresetMenu();
  updatePresetUI();
  if (state.fileCount) $('file-info').textContent = t('file_ok', state.fileCount);
  if (state.last) renderChecks();
}

// ---------- presets ----------
const sel = $('preset');

function buildPresetMenu() {
  const keep = sel.value;
  sel.innerHTML = '';
  for (const cat of ['photo', 'signature', 'document']) {
    const items = state.presets.filter((p) => p.category === cat);
    if (!items.length) continue;
    const g = document.createElement('optgroup');
    g.label = t(`cat_${cat}`);
    for (const p of items) g.append(new Option(p.name, p.id));
    sel.append(g);
  }
  sel.append(new Option(t('custom'), 'custom'));
  if (keep && [...sel.options].some((o) => o.value === keep)) sel.value = keep;
}

function customPreset() {
  const maxKB = parseFloat($('c-max').value);
  if (!(maxKB > 0)) return null;
  const w = parseInt($('c-w').value, 10), h = parseInt($('c-h').value, 10);
  const crop = w > 0 && h > 0;
  const p = { id: 'custom', name: 'Custom', category: crop ? 'photo' : 'document', output: $('c-output').value,
    minKB: parseFloat($('c-min').value) || 0, maxKB, background: '#ffffff' };
  if (crop) { p.width = w; p.height = h; }
  return p;
}

function currentPreset() {
  return sel.value === 'custom' ? customPreset() : state.presets.find((p) => p.id === sel.value);
}

const isCrop = (p) => !!(p.width || p.aspect);
const multi = (p) => !isCrop(p) && p.output === 'pdf';

function describe(p) {
  const parts = [p.output === 'pdf' ? 'PDF' : 'JPG'];
  const min = p.minKB ? `${p.minKB}–` : '≤ ';
  parts.push(`${min}${p.maxKB} ${t('kb')}`);
  if (p.width) parts.push(`${p.width}×${p.height} ${t('px')}`);
  else if (p.aspect) parts.push(`${p.aspect}`);
  return parts.join(' · ');
}

function updatePresetUI() {
  const custom = sel.value === 'custom';
  $('custom').hidden = !custom;
  const p = currentPreset();
  $('req').textContent = p ? describe(p) : '';
  const note = $('preset-note');
  note.hidden = custom || !p;
  if (!custom && p) {
    const lines = [];
    if (p.notes) lines.push(p.notes);
    lines.push(p.lastVerified ? `${t('verified_on')} ${p.lastVerified}` : t('unverified'));
    note.textContent = lines.join(' ');
  }
  const file = $('file');
  file.multiple = !!(p && multi(p));
  document.querySelector('#drop > span').textContent = t(file.multiple ? 'drop_hint_multi' : 'drop_hint');
  $('cropui').hidden = !(p && isCrop(p) && state.bitmaps.length);
  refreshPreview();
  $('go').disabled = !(state.bitmaps.length && p);
}

// ---------- files + preview ----------
async function setFiles(fileList) {
  const info = $('file-info');
  $('go').disabled = true; // never process while bitmaps are being swapped
  $('status').textContent = '';
  $('result').hidden = true;
  try {
    const p = currentPreset();
    const files = [...fileList].slice(0, p && multi(p) ? 30 : 1);
    state.bitmaps.forEach((b) => b.close?.());
    state.bitmaps = await Promise.all(files.map(loadBitmap));
    state.zoom = 1; state.panX = 0.5; state.panY = 0.5; $('zoom').value = 1;
    info.hidden = false;
    state.fileCount = state.bitmaps.length;
    info.textContent = t('file_ok', state.fileCount);
  } catch {
    state.bitmaps = [];
    state.fileCount = 0;
    info.hidden = false;
    info.textContent = t('err_load');
  }
  updatePresetUI();
}

function refreshPreview() {
  const p = currentPreset();
  if (!p || !isCrop(p) || !state.bitmaps.length) return;
  const { w, h } = targetSize(p);
  const c = $('preview');
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  drawCropped(state.bitmaps[0], c, { zoom: state.zoom, panX: state.panX, panY: state.panY,
    background: p.background || '#ffffff', grayscale: $('gray').checked });
}

// drag to pan
(() => {
  const c = $('preview');
  let drag = null;
  c.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointerup', () => { drag = null; });
  c.addEventListener('pointercancel', () => { drag = null; });
  c.addEventListener('pointermove', (e) => {
    if (!drag || !state.bitmaps.length) return;
    const rect = c.getBoundingClientRect();
    const k = c.width / rect.width;
    const o = overflow(state.bitmaps[0], c.width, c.height, state.zoom);
    if (o.x > 1) state.panX = Math.min(1, Math.max(0, state.panX - ((e.clientX - drag.x) * k) / o.x));
    if (o.y > 1) state.panY = Math.min(1, Math.max(0, state.panY - ((e.clientY - drag.y) * k) / o.y));
    drag = { x: e.clientX, y: e.clientY };
    refreshPreview();
  });
})();

$('zoom').addEventListener('input', (e) => { state.zoom = parseFloat(e.target.value); refreshPreview(); });
$('gray').addEventListener('change', refreshPreview);
$('file').addEventListener('change', (e) => { if (e.target.files.length) setFiles(e.target.files); });
sel.addEventListener('change', () => { $('result').hidden = true; updatePresetUI(); });
['c-output', 'c-min', 'c-max', 'c-w', 'c-h'].forEach((id) => $(id).addEventListener('input', updatePresetUI));
$('lang').addEventListener('click', () => {
  state.lang = state.lang === 'ar' ? 'en' : 'ar';
  try { localStorage.setItem('formfit-lang', state.lang); } catch { /* ignore */ }
  applyLang();
});

const drop = $('drop');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) setFiles(e.dataTransfer.files); });

// ---------- processing ----------
function scaleSteps(fixed) {
  return fixed ? [{ scale: 1, qMin: 0.1 }]
    : [1, 0.85, 0.7, 0.55, 0.42].map((scale) => ({ scale, qMin: 0.45 })).concat({ scale: 0.32, qMin: 0.2 });
}

async function process() {
  const p = currentPreset();
  if (!p) { $('status').textContent = t('err_rules'); return; }
  const gray = $('gray').checked;
  const bg = p.background || '#ffffff';
  const { lo, hi } = byteWindow(p.minKB, p.maxKB);
  const crop = isCrop(p);
  const fixed = !!p.width;

  const renderAllAt = (scale) => {
    if (crop) {
      const { w, h } = targetSize(p);
      const c = makeCanvas(fixed ? w : w * scale, fixed ? h : h * scale);
      drawCropped(state.bitmaps[0], c, { zoom: state.zoom, panX: state.panX, panY: state.panY, background: bg, grayscale: gray });
      return [c];
    }
    return state.bitmaps.map((b) => {
      const { w, h } = fitSize(b, p.maxSide || 1600, scale);
      const c = makeCanvas(w, h);
      drawFit(b, c, { background: bg, grayscale: gray });
      return c;
    });
  };
  const scales = scaleSteps(fixed);

  $('go').disabled = true;
  $('status').textContent = t('working');
  await new Promise((r) => setTimeout(r, 30)); // let the UI paint
  try {
    const res = p.output === 'pdf'
      ? await encodePdf({ renderAllAt, lo, hi, scales })
      : await encodeImage({ renderAt: (s) => renderAllAt(s)[0], lo, hi, scales });
    showResult(p, res, lo, hi, crop && fixed);
    $('status').textContent = '';
  } catch (err) {
    $('status').textContent = `${t('err_load')} (${err.message})`;
  } finally {
    $('go').disabled = false;
  }
}

function renderChecks() {
  const { res, lo, hi, fixedDims } = state.last;
  const ul = $('checks');
  ul.innerHTML = '';
  const add = (text, cls = '') => { const li = document.createElement('li'); li.textContent = text; if (cls) li.className = cls; ul.append(li); };
  const kb = (res.bytes.length / 1000).toFixed(1);
  const inRange = res.bytes.length >= lo && res.bytes.length <= hi;
  add(`${t('r_size')}: ${kb} ${t('kb')} (${res.bytes.length.toLocaleString('en')} bytes) — ${t(inRange ? 'r_within' : 'r_outside')}`, inRange ? '' : 'bad');
  add(`${t('r_dims')}: ${res.width}×${res.height} ${t('px')}`);
  if (res.pages > 1) add(`${t('r_pages')}: ${res.pages}`);
  add(t('r_meta'));
  if (res.padded) add(t('r_padded'), 'warn');
  if (res.scale < 1 && !fixedDims) add(t('r_scaled'), 'warn');
  if (res.belowMin) add(t('r_belowmin'), 'warn');
  if (!res.fits) add(t('r_fail'), 'bad');
}

function showResult(p, res, lo, hi, fixedDims) {
  state.last = { res, lo, hi, fixedDims };
  renderChecks();
  if (state.url) URL.revokeObjectURL(state.url);
  const isPdf = p.output === 'pdf';
  const blob = new Blob([res.bytes], { type: isPdf ? 'application/pdf' : 'image/jpeg' });
  state.url = URL.createObjectURL(blob);
  const a = $('download');
  a.href = state.url;
  a.download = `formfit-${p.id}.${isPdf ? 'pdf' : 'jpg'}`;
  const img = $('result-img');
  img.hidden = isPdf;
  if (!isPdf) img.src = state.url;
  $('result').hidden = false;
  $('result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

$('go').addEventListener('click', process);

// ---------- start ----------
(async function init() {
  try { state.presets = await loadPresets('presets/'); } catch { state.presets = []; }
  applyLang();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
