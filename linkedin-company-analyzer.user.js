// ==UserScript==
// @name         LinkedIn Company Analyzer (通用版)
// @namespace    sinclair.linkedin.company.analyzer
// @version      1.2.0
// @description  在 LinkedIn 公司页右侧注入 AI 面板，客观分析这家公司的情况
// @match        https://www.linkedin.com/company/*
// @match        https://www.linkedin.com/in/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @connect      *
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/singnaam/userscripts/main/linkedin-company-analyzer.user.js
// @downloadURL  https://raw.githubusercontent.com/singnaam/userscripts/main/linkedin-company-analyzer.user.js
// ==/UserScript==

(function () {
  'use strict';

  // ---------- 通用版配置（自己填，存在浏览器本地）----------
  // Tampermonkey 图标 -> 本脚本 -> 设置 API，依次填 Base / Key / Model
  // 支持任何 OpenAI 兼容接口，例：
  //   OpenRouter  base=https://openrouter.ai/api/v1                 model=openrouter/free
  //   DeepSeek    base=https://api.deepseek.com/v1                  model=deepseek-flash
  //   Qwen 百炼   base=https://dashscope.aliyuncs.com/compatible-mode/v1  model=qwen-flash
  //   OpenAI      base=https://api.openai.com/v1                    model=gpt-4o-mini

  // 两套供应商：主供应商限流/出错时自动切备用
  function getConfigs() {
    return [
      { label: '主供应商', base: GM_getValue('api_base', ''), key: GM_getValue('api_key', ''), model: GM_getValue('api_model', '') },
      { label: '备用供应商', base: GM_getValue('api2_base', ''), key: GM_getValue('api2_key', ''), model: GM_getValue('api2_model', '') },
    ].filter((c) => c.base && c.key && c.model);
  }

  function setupApi(prefix, label) {
    const base = prompt(label + ' API Base URL（OpenAI 兼容）', GM_getValue(prefix + '_base', ''));
    if (base === null) return;
    const key = prompt(label + ' API Key', GM_getValue(prefix + '_key', ''));
    if (key === null) return;
    const model = prompt(label + ' Model 名称', GM_getValue(prefix + '_model', ''));
    if (model === null) return;
    GM_setValue(prefix + '_base', base.trim().replace(/\/$/, ''));
    GM_setValue(prefix + '_key', key.trim());
    GM_setValue(prefix + '_model', model.trim());
    sessionStorage.clear();
    alert(label + '已保存。刷新 LinkedIn 公司页即可自动分析。');
  }

  GM_registerMenuCommand('设置主供应商 API', () => setupApi('api', '主供应商'));
  GM_registerMenuCommand('设置备用供应商 API（限流时自动切换）', () => setupApi('api2', '备用供应商'));

  // ---------- 从页面提取公司信息 ----------
  function extractCompanyInfo() {
    const pick = (sel) => document.querySelector(sel)?.innerText?.trim() || '';
    const name =
      pick('h1') ||
      document.title.replace(/\s*\|\s*LinkedIn.*$/i, '').trim();

    // 公司页主内容区文字（简介、行业、规模、总部等都在里面），截断避免超长
    const main = document.querySelector('main') || document.body;
    let text = (main.innerText || '').replace(/\n{3,}/g, '\n\n').trim();
    if (text.length > 6000) text = text.slice(0, 6000);

    return { name, url: location.href.split('?')[0], text, isPerson: location.pathname.startsWith('/in/') };
  }

  // ---------- 调用模型 ----------
  async function callModel(info, compareName) {
    const configs = getConfigs();
    if (!configs.length) {
      throw new Error('未设置 API。点 Tampermonkey 图标 -> 本脚本 -> 设置主供应商 API。');
    }
    let lastErr = null;
    for (const cfg of configs) {
      try {
        const out = await requestOnce(cfg, info, compareName);
        return out + `\n\n---\n*由${cfg.label}（${cfg.model}）生成*`;
      } catch (e) {
        lastErr = e; // 限流/出错自动试下一套
      }
    }
    throw new Error('两套供应商都失败。最后错误：' + (lastErr ? lastErr.message : '未知'));
  }

  function requestOnce({ base, key, model }, info, compareName) {
    return new Promise((resolve, reject) => {
      const promptText = info.isPerson ? [
        '你是一个务实、眼光准的香港金融圈连接顾问。用户在香港找 settlement/operations/KYC/compliance 的 junior 岗位，正在扩 LinkedIn 人脉到 500+。你要判断这个人值不值得 connect、值不值得主动私信，而不是审判他够不够格。',
        '校准铁律（最重要）：connect 成本接近零，门槛要低。只要是香港金融/支付/电商相关真人——同行 junior、operations/settlement/KYC/compliance 从业者、HR/recruiter、校友、目标公司员工、行业信息源——默认值得 connect，不要因为他级别低、帮不上大忙、公司不够大就判「不值得」。普通同行就是人脉的基本盘：未来同事、行业消息、岗位风声、互相点赞扩散曝光，都有价值。不要要求对方能直接内推或帮用户进持牌机构才算有价值。',
        '只有这几类才判不值得：明显假号/营销号/卖课卖保险拉人头、与金融完全无关、灰产/诈骗嫌疑、资料空到看不出是真人。头衔含糊、跳槽多、公司小，只是打折项，不是死刑；包装吹水也先看有没有可连接的真实交集。',
        '私信门槛高于 connect：有具体交集（同校/同行细分/目标公司/对方发过相关内容/HR 正在招人）才建议私信，并给一句自然的开场角度；没有交集就 connect 即可、不要硬聊。级别太高（MD/合伙人）通常 connect 可以、私信大概率没回，直说即可，不要因此判不值得。',
        '不编造他没写的东西，页面没显示就说没显示。评价要具体有依据，但语气是帮用户挑人脉，不是毒舌审判；缺点点到为止，重点放在「怎么用这个连接」。',
        '分层参考（他现在公司/职位的层级，只作背景，不作门槛）：S顶级持牌（汇丰/高盛）> A强持牌/全球头部平台（富途/Binance）> B中小持牌（本地证券/HashKey）> C无牌正规fintech > D底层（没牌OTC/找换店/壳）。C/D 层的人如果做的是真 operations/KYC，照样可以 connect 当同行信息源。',
        '',
        '用简体中文，Markdown 格式输出：',
        '## 一句话定性',
        '他本质上是什么人、在圈子里大概什么位置（例：「中小券商 operations 中层，和你同细分」）。',
        '## 和你的交集',
        '具体交集点：同细分/同校/目标公司/HR/行业信息源，逐点列；没有就直说没有。',
        '## 价值在哪',
        '这个连接实际能带来什么（岗位风声/行业信息/内推可能/未来同事/曝光扩散），按可能性大小说，不要夸大，也不要因为价值小就否定——小价值也值得一个 connect。',
        '## 包装成分',
        '哪些是硬通货（牌照/大公司经历/真技能），哪些是话术。简短即可，不用长篇拆穿。',
        '## 结论',
        '四选一并说明：**立即 connect 并可私信**（附一句开场角度）/ **connect 即可，不用私信** / **先观察**（说明等什么信号）/ **不用理**（仅限假号、营销、灰产、无关）。附「连接价值 x/10」：校准锚点——普通相关同行约 5-6 分，目标公司员工/HR/同细分中层约 7-8 分，能直接带来机会的 9-10 分；4 分以下只给无关或可疑账号。不要把正常同行打到 4 分以下。',
        '',
        `姓名：${info.name}`,
        `LinkedIn：${info.url}`,
        '--- 个人页内容 ---',
        info.text,
      ].join('\n') : compareName ? [
        '你是一个极其严格、毒舌的香港金融行业老兵。用户在香港找 settlement/operations/KYC/compliance 的 junior 岗位。',
        `请把当前公司「${info.name}」和「${compareName}」做正面对比。当前公司的信息来自下面 LinkedIn 页面；${compareName} 用你确知的公开常识，不确定的地方明说，不要编造牌照和数字。`,
        '分层标准：S顶级持牌（汇丰/高盛）> A强持牌/全球头部平台（富途/Binance）> B中小持牌（本地证券/HashKey）> C无牌正规fintech > D底层（没牌OTC/找换店/壳）。',
        '',
        '用简体中文，Markdown 格式输出：',
        '## 正面对比',
        `必须用表格，第一列行名不许省略：| | ${info.name} | ${compareName} |，行依次为：本质生意、鄙视链层级、牌照、规模/品牌、经验含金量、风险。`,
        '## 差距有多大',
        '直说两家差几层、差在哪。举例说明：在弱的那家干一年，跳去强的那家，HR 会怎么看这段经历。',
        '## 结论',
        '如果两家都给 offer，选哪家、为什么，一句话。如果当前公司明显不如对方，直说不要自我安慰。',
        '',
        `当前公司：${info.name}`,
        `LinkedIn：${info.url}`,
        '--- 当前公司页面内容 ---',
        info.text,
      ].join('\n') : [
        '你是一个极其严格、毒舌的香港金融行业老兵，专门拆穿公司包装。用户在香港找 settlement/operations/KYC/compliance 的 junior 岗位，最怕被没牌照的公司用高大上话术忽悠。',
        '',
        '铁律：',
        '- 禁止复述、翻译或美化公司自己的宣传话术。公司自称「全球领先」「创新生态」「保密隐秘」一律当废话，直接翻译成它实际在干的生意。',
        '- 先定性，再评价。业务说不清、牌照不提、实体含糊的，默认按最差合理解释，并明说为什么。',
        '- 不编造具体数字和牌照；页面没写的牌照就是「没显示=大概率没有」，不要替它假设有。',
        '- 毒舌但要有依据：每句狠话后面跟证据或推理，不许无脑骂。',
        '',
        '参考系（香港金融鄙视链，必须细致分层，同为 crypto 也天差地别，不许一刀切）：',
        '判断维度：牌照（有没有、哪国、含金量）× 规模（员工/用户/交易量）× 品牌（跳槽时 HR 认不认）× 经验可迁移性。',
        'S层 顶级持牌：汇丰/渣打/中银香港、高盛/摩根士丹利香港、头部资管。牌照+品牌双满，进去就是背书。',
        'A层 强持牌/全球头部平台：中型银行、富途/老虎等上市券商、Binance/OKX/Coinbase 等全球头部交易所（即使香港无牌，全球规模和品牌摆在那里，HR 认）、蚂蚁/腾讯金融科技。',
        'B层 中小持牌：本地中小证券/期货公司（SFC 牌）、持牌 MSO/支付中型公司、虚拟银行、HashKey/OSL 等香港持牌虚拟资产平台。有牌但品牌弱，经验真实可迁移。',
        'C层 无牌但正规：无牌 fintech、跨境支付二线、合规/基金服务商、Web3 中型项目方。业务真实但没牌照背书，跳槽要解释。',
        'D层 底层：没牌 crypto OTC/场外兑换小店、找换店、离岸 CFD/FX 小平台、几十人挂名「全球运营/保密咨询」的壳。经验不被持牌机构承认，还可能沾灰产，简历减分。',
        '注意：Binance 是 A 层，街边没牌 OTC 是 D 层，中间差三层。分层时先看规模和品牌，再看牌照，不许因为同属 crypto 就同级。',
        '',
        '用简体中文，按以下结构输出，Markdown 格式：',
        '## 一句话定性',
        '直接说它本质是什么生意（例：「就是个没牌的 crypto OTC，别被『全球保密运营』骗了」）。',
        '## 鄙视链位置',
        '给出层级（S/A/B/C/D，可带 +/-，如 B-）和排名感（如「香港金融圈大概前 30% / 后 10%」），说明判断依据：牌照、规模、品牌各打几分。',
        '## 坐标系',
        '必须用下面这个表格格式，第一列是行名（纵轴），不许省略行名，不许多加行：',
        '| | 上一层（X） | 同层（Y，本公司） | 下一层（Z） |',
        '|---|---|---|---|',
        '| 代表公司 | 2-3家 | 2-3家（不含本公司） | 2-3家 |',
        '| 牌照 | 一句话 | 一句话 | 一句话 |',
        '| 规模/品牌 | 一句话 | 一句话 | 一句话 |',
        '| 经验含金量 | 一句话 | 一句话 | 一句话 |',
        'X/Y/Z 换成实际层级字母（如 S/A/B）。代表公司选香港求职者熟悉的真公司。让用户一眼看到这家公司跟谁坐一桌、头上脚下是谁、差距在哪。',
        '## 牌照与实体',
        '页面显示了什么牌照/监管/实体信息；没显示的明确指出。香港实体、办公室、员工数是否对得上它的自我描述。',
        '## 真实价值',
        '在这里干一年，跳去持牌机构时这段经历值多少钱、要不要解释、会不会减分。真正有价值的东西是什么（牌照背书/品牌/技能/人脉/纯工资），没有就直说没有。',
        '## 结论',
        '投还是不投，一句话。附「含金量评分 x/10」和「风险评分 x/10」（风险越高分越高）。',
        '',
        `公司名：${info.name}`,
        `LinkedIn：${info.url}`,
        '--- 页面内容 ---',
        info.text,
      ].join('\n');

      GM_xmlhttpRequest({
        method: 'POST',
        url: `${base}/chat/completions`,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        data: JSON.stringify({
          model,
          messages: [{ role: 'user', content: promptText }],
          temperature: 0.7,
        }),
        timeout: 60000,
        onload(res) {
          try {
            const data = JSON.parse(res.responseText);
            if (res.status >= 400) {
              reject(new Error(`API ${res.status}：${data?.error?.message || res.responseText.slice(0, 300)}`));
              return;
            }
            const out = data?.choices?.[0]?.message?.content?.trim();
            if (!out) reject(new Error('模型没有返回内容'));
            else resolve(out);
          } catch (e) {
            reject(new Error('解析响应失败：' + e.message));
          }
        },
        onerror() { reject(new Error('网络错误，检查 API Base 是否正确')); },
        ontimeout() { reject(new Error('请求超时（60s）')); },
      });
    });
  }

  // ---------- Markdown 渲染（轻量版：标题/粗体/斜体/列表/链接/代码/引用）----------
  function renderMarkdown(md) {
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const inline = (s) => esc(s)
      .replace(/`([^`]+)`/g, '<code style="background:#f0f0f0;padding:1px 5px;border-radius:4px;font-size:13px">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener" style="color:#0a66c2">$1</a>');

    const lines = md.split('\n');
    let html = '', inUl = false, inOl = false;

    // 表格：| a | b | / |---|---| / | 1 | 2 |
    const isTableRow = (s) => /^\|.*\|$/.test(s);
    const isTableSep = (s) => /^\|?[\s:|-]+\|?$/.test(s) && s.includes('-');
    const cells = (s) => s.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const closeLists = () => {
      if (inUl) { html += '</ul>'; inUl = false; }
      if (inOl) { html += '</ol>'; inOl = false; }
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) { closeLists(); continue; }
      // 表格开始：当前行是表头、下一行是分隔行
      if (isTableRow(line) && i + 1 < lines.length && isTableSep(lines[i + 1].trim())) {
        closeLists();
        const head = cells(line);
        i += 2;
        let rows = '';
        while (i < lines.length && isTableRow(lines[i].trim())) {
          rows += '<tr>' + cells(lines[i].trim()).map((c) =>
            `<td style="border:1px solid #e0e0e0;padding:5px 8px;vertical-align:top">${inline(c)}</td>`).join('') + '</tr>';
          i++;
        }
        i--;
        html += '<div style="overflow-x:auto;margin:8px 0"><table style="border-collapse:collapse;width:100%;font-size:13px">' +
          '<tr>' + head.map((c) =>
            `<th style="border:1px solid #e0e0e0;padding:5px 8px;background:#0a2a4a;color:#fff;text-align:left">${inline(c)}</th>`).join('') +
          '</tr>' + rows + '</table></div>';
        continue;
      }
      const h = line.match(/^(#{1,4})\s+(.*)/);
      if (h) {
        closeLists();
        const size = [18, 16, 15, 14][h[1].length - 1];
        html += `<div style="font-size:${size}px;font-weight:700;margin:12px 0 6px;color:#0a2a4a">${inline(h[2])}</div>`;
        continue;
      }
      if (/^[-*]\s+/.test(line)) {
        if (!inUl) { closeLists(); html += '<ul style="margin:6px 0;padding-left:20px">'; inUl = true; }
        html += `<li style="margin:3px 0">${inline(line.replace(/^[-*]\s+/, ''))}</li>`;
        continue;
      }
      const ol = line.match(/^\d+[.、)]\s*(.*)/);
      if (ol) {
        if (!inOl) { closeLists(); html += '<ol style="margin:6px 0;padding-left:22px">'; inOl = true; }
        html += `<li style="margin:5px 0">${inline(ol[1])}</li>`;
        continue;
      }
      if (/^>\s?/.test(line)) {
        closeLists();
        html += `<div style="border-left:3px solid #0e7c86;padding:4px 10px;margin:8px 0;color:#555;background:#f6fbfb">${inline(line.replace(/^>\s?/, ''))}</div>`;
        continue;
      }
      if (/^(-{3,}|\*{3,})$/.test(line)) { closeLists(); html += '<hr style="border:0;border-top:1px solid #e5e5e5;margin:10px 0">'; continue; }
      closeLists();
      html += `<p style="margin:6px 0">${inline(line)}</p>`;
    }
    closeLists();
    return html;
  }

  // ---------- 注入面板 ----------
  let lastUrl = '';

  function injectPanel() {
    if (document.getElementById('li-company-analyzer')) return;

    const panel = document.createElement('div');
    panel.id = 'li-company-analyzer';
    panel.style.cssText = [
      'position:fixed !important', 'top:76px', 'right:16px', 'width:360px !important',
      'max-height:calc(100vh - 96px)', 'overflow:auto', 'z-index:2147483647',
      'background:#fff', 'border:1px solid #d9d9d9', 'border-radius:10px',
      'box-shadow:0 4px 20px rgba(0,0,0,.18)', 'display:block !important',
      'font:14px/1.6 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif', 'color:#1d2226',
    ].join(';');

    panel.innerHTML = `
      <div id="lica-header" style="display:flex !important;flex:none;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid #eee;background:#0a2a4a;color:#fff;border-radius:10px 10px 0 0;cursor:move;user-select:none">
        <b>AI 公司分析</b>
        <span>
          <button id="lica-run" style="background:#0e7c86;color:#fff;border:0;border-radius:6px;padding:5px 12px;cursor:pointer">分析这家公司</button>
          <button id="lica-compare-btn" style="background:#0a2a4a;color:#fff;border:1px solid #fff;border-radius:6px;padding:5px 10px;cursor:pointer;margin-left:6px">对比</button>
          <button id="lica-fold" title="折叠/展开" style="background:transparent;color:#fff;border:0;font-size:15px;cursor:pointer;margin-left:6px">—</button>
          <button id="lica-close" style="background:transparent;color:#fff;border:0;font-size:16px;cursor:pointer;margin-left:2px">×</button>
        </span>
      </div>
      <div id="lica-body" style="display:block !important;padding:12px 14px;white-space:pre-wrap;word-break:break-word;color:#444">
        正在自动分析…
      </div>`;

    document.body.appendChild(panel);

    panel.querySelector('#lica-close').onclick = () => panel.remove();
    if (location.pathname.startsWith('/in/')) {
      panel.querySelector('#lica-run').textContent = '分析这个人';
      panel.querySelector('#lica-compare-btn').style.display = 'none';
    }

    // 折叠/展开
    const foldBtn = panel.querySelector('#lica-fold');
    foldBtn.onclick = (e) => {
      e.stopPropagation();
      const body = panel.querySelector('#lica-body');
      const folded = body.style.display === 'none';
      body.style.display = folded ? '' : 'none';
      foldBtn.textContent = folded ? '—' : '＋';
      panel.style.width = folded ? '360px' : 'auto';
    };

    // 拖动（按住标题栏拖；点按钮不触发）
    const header = panel.querySelector('#lica-header');
    header.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      const rect = panel.getBoundingClientRect();
      const dx = e.clientX - rect.left, dy = e.clientY - rect.top;
      panel.style.left = rect.left + 'px';
      panel.style.top = rect.top + 'px';
      panel.style.right = 'auto';
      const move = (ev) => {
        panel.style.left = Math.max(0, Math.min(innerWidth - 80, ev.clientX - dx)) + 'px';
        panel.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy)) + 'px';
      };
      const up = () => {
        removeEventListener('mousemove', move);
        removeEventListener('mouseup', up);
      };
      addEventListener('mousemove', move);
      addEventListener('mouseup', up);
      e.preventDefault();
    });
    // 自动分析：面板注入后自动跑一次（同一公司同一会话只跑一次，省免费额度）
    const cacheKey = 'lica:' + location.pathname.split('/').slice(0,3).join('/');
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) {
      const body = panel.querySelector('#lica-body');
      body.style.color = '#1d2226';
      body.style.whiteSpace = 'normal';
      body.innerHTML = renderMarkdown(cached);
      panel.querySelector('#lica-run').textContent = location.pathname.startsWith('/in/') ? '分析这个人' : '重新分析';
    } else {
      if (location.pathname.startsWith('/company/')) setTimeout(() => panel.querySelector('#lica-run')?.click(), 800);
      else panel.querySelector('#lica-body').textContent = '个人页：点「分析这个人」手动分析（不会自动跑）。';
    }
    panel.querySelector('#lica-run').onclick = async () => {
      const body = panel.querySelector('#lica-body');
      const btn = panel.querySelector('#lica-run');
      btn.disabled = true;
      btn.textContent = '分析中…';
      body.style.color = '#444';
      body.textContent = '正在读取页面并调用模型…';
      try {
        const info = extractCompanyInfo();
        const result = await callModel(info);
        body.style.color = '#1d2226';
        body.style.whiteSpace = 'normal';
        body.innerHTML = renderMarkdown(result);
        try { sessionStorage.setItem('lica:' + location.pathname.split('/').slice(0,3).join('/'), result); } catch (e) {}
      } catch (e) {
        body.style.color = '#b00020';
        body.textContent = '出错：' + e.message;
      } finally {
        btn.disabled = false;
        btn.textContent = location.pathname.startsWith('/in/') ? '重新分析这个人' : '重新分析';
      }
    };

    // 对比：输入公司名 -> 当前公司 vs 该公司
    const compareBtn = panel.querySelector('#lica-compare-btn');
    const doCompare = async () => {
      const target = (prompt('输入要对比的公司名，如 Binance') || '').trim();
      if (!target) return;
      const body = panel.querySelector('#lica-body');
      compareBtn.disabled = true;
      compareBtn.textContent = '对比中…';
      body.style.color = '#444';
      body.style.whiteSpace = 'pre-wrap';
      body.textContent = '正在对比…';
      try {
        const info = extractCompanyInfo();
        const result = await callModel(info, target);
        body.style.color = '#1d2226';
        body.style.whiteSpace = 'normal';
        body.innerHTML = renderMarkdown(result);
      } catch (e) {
        body.style.color = '#b00020';
        body.textContent = '出错：' + e.message;
      } finally {
        compareBtn.disabled = false;
        compareBtn.textContent = '对比';
      }
    };
    compareBtn.onclick = doCompare;
  }

  // LinkedIn 是 SPA：只在换公司/换人时重新注入，点 Jobs/Posts 等 tab 不重跑
  function tick() {
    if (!location.pathname.startsWith('/company/') && !location.pathname.startsWith('/in/')) return;
    const slug = location.pathname.split('/').slice(0, 3).join('/'); // /company/xxx 或 /in/xxx
    if (slug !== lastUrl) {
      lastUrl = slug;
      document.getElementById('li-company-analyzer')?.remove();
    }
    injectPanel();
  }

  tick();
  setInterval(tick, 1000);
})();
