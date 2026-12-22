// Pages work without this file: forms submit and links open. It answers in place, scans labels, copies and remembers.

import { encodeBox, modelCodes } from './codes.js';

const BOX_KEY = 'recall-envelope:box:v1';
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

async function checkModel(params) {
  const response = await fetch(`/api/check-model?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(8000) });
  if (!response.ok && response.status !== 400) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** Shows a short message on a button, then puts its own words back. */
function tell(button, text, done = true) {
  const label = $('[data-label]', button) ?? button;
  button.dataset.words ??= label.textContent;
  label.textContent = text;
  button.toggleAttribute('data-done', done);
  clearTimeout(button.timer);
  button.timer = setTimeout(() => {
    label.textContent = button.dataset.words;
    button.removeAttribute('data-done');
  }, 2500);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = element('textarea', { value: text, className: 'visually-hidden' });
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    return copied;
  }
}

/* Pasted AI answer. The result is drawn on the server; this only puts it beside the form. */

const checkForm = $('[data-check-form]');
const checkResult = $('[data-check-result]');

async function checkAnswer(address, options) {
  const busy = $('.button-ink', checkForm);
  const words = busy.textContent;
  busy.textContent = '문장마다 대조하고 있어요';
  busy.disabled = true;
  checkResult.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch(address, { ...options, signal: AbortSignal.timeout(30_000) });
    const answer = await response.json();
    if (!response.ok) throw new Error(answer.error);
    if (answer.text) checkForm.text.value = answer.text;
    checkResult.innerHTML = answer.html;
  } catch (error) {
    const slow = error.name === 'TimeoutError' || error.name === 'TypeError' || error.name === 'SyntaxError';
    checkResult.replaceChildren(
      element('div', { className: 'notice', role: 'alert' },
        element('strong', { textContent: slow ? '연결이 끊겨 대조하지 못했어요' : error.message }),
        element('p', { textContent: '붙여넣은 글은 그대로 있어요. 다시 누르면 이어서 대조해요.' })),
    );
  } finally {
    busy.textContent = words;
    busy.disabled = false;
    checkResult.removeAttribute('aria-busy');
    if (checkResult.getBoundingClientRect().top > innerHeight * 0.6) checkResult.scrollIntoView({ block: 'start' });
  }
}

checkForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  checkAnswer('/api/check-answer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: checkForm.text.value }) });
});
for (const preset of $$('[data-preset]')) {
  preset.addEventListener('click', (event) => {
    event.preventDefault();
    checkAnswer(`/api/check-answer?preset=${preset.dataset.preset}`);
  });
}

/* Sending on. Listened for on the document, because results arrive later. */

document.addEventListener('click', async (event) => {
  const share = event.target.closest('[data-share]');
  const copy = event.target.closest('[data-copy-text]');
  const open = event.target.closest('[data-open]');
  if (open) document.getElementById(open.dataset.open).open = true;
  if (copy) {
    const copied = await copyText(copy.dataset.copyText);
    tell(copy, copied ? '복사했어요' : '복사하지 못했어요', copied);
  }
  if (share) {
    const { text, url } = share.dataset;
    if (navigator.share) {
      try {
        await navigator.share({ title: '리콜 봉투', text, url });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    const copied = await copyText(`${text} ${url}`);
    tell(share, copied ? '보낼 문구를 복사했어요' : '복사하지 못했어요', copied);
  }
});
if (location.hash === '#baseline') document.getElementById('baseline')?.setAttribute('open', '');

/* Model and lot checker */

for (const form of $$('[data-checker]')) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const model = form.model.value.trim();
    const verdict = $('[data-verdict]', form);
    verdict.textContent = '공표 목록과 대조하고 있어요.';
    try {
      const { brand, recall } = form.dataset;
      const answer = await checkModel(recall ? { recall, model } : { brand, model });
      if (answer.html) verdict.innerHTML = answer.html;
      else showHits(verdict, answer);
      fillInquiry(model);
      for (const keep of $$('[data-keep]')) keep.dataset.model = model;
    } catch {
      verdict.textContent = '연결이 끊겨 대조하지 못했어요. 다시 눌러 주세요.';
    }
  });
}

function showHits(verdict, answer) {
  verdict.replaceChildren();
  if (answer.error) {
    verdict.textContent = '번호를 세 글자 이상 적어 주세요.';
  } else if (!answer.hits.length) {
    verdict.append(
      element('strong', { className: 'clear', textContent: `공표 ${answer.brand_notices ?? 0}건의 목록에는 없는 번호예요.` }),
      ' 제조 기간으로만 정한 대상도 있으니 원문도 확인하세요.',
    );
  } else {
    const [hit] = answer.hits;
    verdict.append(
      element('strong', {
        className: 'found',
        textContent: hit.verdict === 'exact' ? '공표된 번호와 일치해요.' : '앞자리가 같아요.',
      }),
      ` ${hit.matched}, ${hit.product_name}. `,
      element('a', { href: hit.url, textContent: '해당 공표 보기' }),
    );
  }
}

function fillInquiry(model) {
  const letter = $('[data-template]');
  if (letter && model) letter.value = letter.value.replace(/^- 제 제품 모델명·제조번호: .*$/m, () => `- 제 제품 모델명·제조번호: ${model}`);
}

/* Copying */

for (const button of $$('[data-copy]')) {
  const original = [...button.childNodes].map((node) => node.cloneNode(true));
  button.addEventListener('click', async () => {
    const field = document.getElementById(button.dataset.copy);
    let copied = false;
    try {
      await navigator.clipboard.writeText(field.value);
      copied = true;
    } catch {
      field.focus();
      field.select();
      copied = document.execCommand('copy');
    }
    button.textContent = copied ? '복사했어요' : '문구를 선택했어요. 길게 눌러 복사하세요';
    button.toggleAttribute('data-done', copied);
    setTimeout(() => {
      button.replaceChildren(...original.map((node) => node.cloneNode(true)));
      button.removeAttribute('data-done');
    }, 2500);
  });
}

/* My home box, kept in this browser only */

const readBox = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(BOX_KEY) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
};
const writeBox = (items) => {
  try {
    localStorage.setItem(BOX_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
};
const sameItem = (a, b) => a.brand === b.brand && a.model === b.model;

/** Sunday that starts the current week in Korea, the same boundary GenRank uses. */
const thisWeek = () => {
  const korea = new Date(Date.now() + 9 * 3600e3);
  korea.setUTCDate(korea.getUTCDate() - korea.getUTCDay());
  return korea.toISOString().slice(0, 10);
};

async function keep({ brand, model, category, slug, recall = '' }) {
  const answer = await checkModel({ brand, model }).catch(() => null);
  const item = { brand, model, category, recall, slug: answer?.brand_slug ?? slug, checkedWeek: thisWeek(), notices: answer?.brand_notices ?? null };
  return writeBox([item, ...readBox().filter((other) => !sameItem(other, item))].slice(0, 50));
}

for (const button of $$('[data-keep]')) {
  button.addEventListener('click', async () => {
    const { brand, model = '', category = '', slug = '', recall = '' } = button.dataset;
    const kept = await keep({ brand, model, category, slug, recall });
    $('[data-keep-label]', button).textContent = kept ? '보관함에 넣었어요' : '이 브라우저에서는 저장할 수 없어요';
    button.toggleAttribute('data-done', kept);
    drawBox();
  });
}

const box = $('[data-box]');

async function drawBox() {
  const items = readBox();
  $('[data-box-count]').textContent = items.length ? `\u00a0(${items.length})` : '';
  if (!box) return;
  const links = $('[data-box-links]');
  links.hidden = !items.length;
  const code = items.length ? encodeBox(items.map(({ brand, model = '', recall = '' }) => ({ brand, model, recall }))) : '';
  $('[data-box-share]').href = `/box?b=${code}`;
  $('[data-box-calendar]').href = `/box.ics?b=${code}`;
  box.replaceChildren(
    ...items.map((item) => {
      const status = element('p', { textContent: '새 공표가 있는지 대조하고 있어요.' });
      const remove = element('button', { type: 'button', className: 'button button-line', textContent: '빼기' });
      remove.setAttribute('aria-label', `${item.brand} ${item.model} 빼기`);
      remove.addEventListener('click', () => {
        writeBox(readBox().filter((other) => !sameItem(other, item)));
        drawBox();
      });
      const name = [item.brand, item.model].filter(Boolean).join(' ');
      const href = item.slug
        ? `/brand/${encodeURIComponent(item.slug)}${item.model ? `?model=${encodeURIComponent(item.model)}` : ''}`
        : `/?q=${encodeURIComponent(item.model || item.brand)}`;
      recheck(item, status);
      return element('li', {}, element('a', { href, textContent: name }), remove, status);
    }),
  );
}

async function recheck(item, status) {
  try {
    const answer = await checkModel({ brand: item.brand, model: item.model });
    const count = answer.brand_notices ?? 0;
    const fresh = item.notices === null ? 0 : count - item.notices;
    const exact = answer.hits?.find((hit) => hit.verdict === 'exact');
    if (exact) {
      status.textContent = `${exact.published_date.replaceAll('-', '.')} 공표 대상 번호와 일치해요.`;
      status.className = 'found';
    } else if (fresh > 0) {
      status.textContent = `${item.checkedWeek} 주 이후 이 브랜드의 새 공표 ${fresh}건이 올라왔어요. 내 모델인지 확인하세요.`;
      status.className = 'fresh';
    } else {
      status.textContent = `새 공표 없음. 브랜드 공표 ${count}건, ${item.checkedWeek} 주에 넣었어요.`;
    }
  } catch {
    status.textContent = '지금은 대조하지 못했어요. 새로고침하면 다시 확인해요.';
  }
}

$('[data-box-form]')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  await keep({ brand: form.brand.value.trim(), model: form.model.value.trim(), category: '', slug: '' });
  form.reset();
  drawBox();
});
drawBox();

/* Label scanner: a live barcode where the browser can read one, or a photo of the label */

const scanner = $('[data-scanner]');
const message = $('[data-scanner-message]');
const video = $('[data-scanner-video]');
const photo = $('[data-label-photo]');
const codes = $('[data-label-codes]');
const typing = $('[data-label-typing]');
const typed = $('#label-text');
let stream = null;
let target = null;

const stopCamera = () => {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
};
const clearPhoto = () => {
  if (photo.src) URL.revokeObjectURL(photo.src);
  photo.removeAttribute('src');
  photo.hidden = true;
  typing.hidden = true;
  typed.value = '';
  codes.replaceChildren();
};
scanner?.addEventListener('close', () => {
  stopCamera();
  clearPhoto();
  target?.focus();
});
$('[data-scanner-close]')?.addEventListener('click', () => scanner.close());

for (const button of $$('[data-scan]')) {
  button.addEventListener('click', () => {
    target = document.getElementById(button.dataset.scan);
    scan();
  });
}

const useCode = (code) => {
  target.value = code;
  scanner.close();
  target.form.requestSubmit();
};

/** Candidates are only offered. The person holding the label taps the one that matches it, or corrects it first. */
function offer(found) {
  codes.replaceChildren(
    ...found.map((code) => {
      const pick = element('button', { type: 'button', className: 'code', textContent: code });
      pick.addEventListener('click', () => useCode(code));
      return element('li', {}, pick);
    }),
  );
}
typed?.addEventListener('input', () => {
  const found = modelCodes(typed.value);
  const plain = typed.value.trim();
  offer(found.length || plain.length < 3 ? found : [plain]);
});
typed?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && typed.value.trim().length >= 3) useCode(modelCodes(typed.value)[0] ?? typed.value.trim());
});

$('[data-label-file]')?.addEventListener('change', async (event) => {
  const [file] = event.currentTarget.files;
  event.currentTarget.value = '';
  if (!file) return;
  stopCamera();
  clearPhoto();
  video.hidden = true;
  photo.src = URL.createObjectURL(file);
  photo.hidden = false;
  typing.hidden = false;
  message.textContent = '사진은 이 기기 안에서만 읽고 보내지 않아요.';
  const found = await readLabel(file);
  offer(found);
  message.textContent = found.length
    ? '라벨과 같은 번호를 누르세요. 다르면 아래에 고쳐 적으세요.'
    : '사진을 보며 모델명을 옮겨 적으세요. 사진 속 글자를 길게 눌러 복사할 수 있는 휴대폰이면 그대로 붙여넣어도 돼요.';
  if (!found.length) typed.focus();
});

/** Uses the text and barcode readers a browser already has; no reader is downloaded for the ones that have none. */
async function readLabel(file) {
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) return [];
  const read = async (name, field) => {
    if (!(name in window)) return [];
    try {
      return (await new window[name]().detect(image)).map((each) => each[field]);
    } catch {
      return [];
    }
  };
  const [bars, texts] = await Promise.all([read('BarcodeDetector', 'rawValue'), read('TextDetector', 'rawValue')]);
  return [...new Set([...modelCodes(texts.join('\n')), ...bars.filter(Boolean)])].slice(0, 8);
}

async function scan() {
  clearPhoto();
  message.textContent = '카메라를 준비하고 있어요.';
  video.hidden = false;
  scanner.showModal();
  const typeInstead = (reason) => {
    stopCamera();
    video.hidden = true;
    message.textContent = `${reason} 라벨 사진으로 찾거나, 모델명과 바코드 숫자를 직접 입력해 주세요.`;
  };
  if (!('BarcodeDetector' in window)) return typeInstead('이 브라우저는 바코드를 바로 읽지 못해요.');
  if (!navigator.mediaDevices?.getUserMedia) return typeInstead('이 화면에서는 카메라를 쓸 수 없어요.');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch (error) {
    return typeInstead(error.name === 'NotAllowedError' ? '카메라 권한이 꺼져 있어요.' : '연결된 카메라를 찾지 못했어요.');
  }
  if (!scanner.open) return stopCamera();
  video.srcObject = stream;
  await video.play();
  message.textContent = '제품 상자나 라벨의 바코드를 비춰 주세요. 바코드가 없으면 라벨 사진으로 찾으세요.';
  const detector = new BarcodeDetector();
  while (scanner.open && stream) {
    const [code] = await detector.detect(video).catch(() => []);
    if (code?.rawValue) return useCode(code.rawValue);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
