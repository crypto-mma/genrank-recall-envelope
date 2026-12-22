// Pages work without this file: forms submit and links open. It answers in place, scans labels, copies and remembers.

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

async function keep({ brand, model, category, slug }) {
  const answer = await checkModel({ brand, model }).catch(() => null);
  const item = { brand, model, category, slug: answer?.brand_slug ?? slug, checkedWeek: thisWeek(), notices: answer?.brand_notices ?? null };
  return writeBox([item, ...readBox().filter((other) => !sameItem(other, item))].slice(0, 50));
}

for (const button of $$('[data-keep]')) {
  button.addEventListener('click', async () => {
    const { brand, model = '', category = '', slug = '' } = button.dataset;
    const kept = await keep({ brand, model, category, slug });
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
      status.textContent = `${item.checkedWeek} 주 이후 새 공표 ${fresh}건이 올라왔어요.`;
      status.className = 'found';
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

/* Label scanner */

const scanner = $('[data-scanner]');
const message = $('[data-scanner-message]');
const video = $('[data-scanner-video]');
let stream = null;
let target = null;

const stopCamera = () => {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
};
scanner?.addEventListener('close', () => {
  stopCamera();
  target?.focus();
});
$('[data-scanner-close]')?.addEventListener('click', () => scanner.close());

for (const button of $$('[data-scan]')) {
  button.addEventListener('click', () => {
    target = document.getElementById(button.dataset.scan);
    scan();
  });
}

async function scan() {
  message.textContent = '카메라를 준비하고 있어요.';
  video.hidden = false;
  scanner.showModal();
  const typeInstead = (reason) => {
    stopCamera();
    video.hidden = true;
    message.textContent = `${reason} 라벨에 적힌 모델명이나 바코드 숫자를 직접 입력해 주세요.`;
  };
  if (!('BarcodeDetector' in window)) return typeInstead('이 브라우저는 바코드 읽기를 지원하지 않아요.');
  if (!navigator.mediaDevices?.getUserMedia) return typeInstead('이 화면에서는 카메라를 쓸 수 없어요.');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch (error) {
    return typeInstead(error.name === 'NotAllowedError' ? '카메라 권한이 꺼져 있어요.' : '연결된 카메라를 찾지 못했어요.');
  }
  if (!scanner.open) return stopCamera();
  video.srcObject = stream;
  await video.play();
  message.textContent = '제품 상자나 라벨의 바코드를 비춰 주세요.';
  const detector = new BarcodeDetector();
  while (scanner.open && stream) {
    const [code] = await detector.detect(video).catch(() => []);
    if (code?.rawValue) {
      target.value = code.rawValue;
      scanner.close();
      target.form.requestSubmit();
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
