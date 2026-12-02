/**
 * Teste da rolagem do site do Flow Type no celular (regra UX011/UX012 do squad, bug do iPhone de 01/12/2026: tela que
 * arrasta e volta elástica, botão do fim que só aparece com o dedo puxando). Toda página tem que rolar até o último
 * elemento, com uma rolagem vertical só, sem corpo travado e sem rodinha esticada.
 *
 * Adaptado de projects/tonaporta/apps/web/scripts/qa-rolagem.cjs. O site é estático (Astro): não tem login, banco,
 * aviso do topo nem botão flutuante. A variação aqui é o FAQ com a última pergunta aberta (a página cresce no fim).
 *
 * Como rodar (com o site no ar, ex.: `cd site && npx astro dev --host 127.0.0.1 --port 4391`):
 *   BASE=http://127.0.0.1:4391 node scripts/qa-rolagem.cjs
 *   SO=home,changelog MOTOR=webkit TAM=390x844 FAQ=1 node scripts/qa-rolagem.cjs   (filtros)
 *
 * O que confere em cada página (Chromium e WebKit, 390x844 com recorte de iPhone e 375x667 sem recorte):
 * 1. rolagem-dentro-de-rolagem: duas caixas que rolam na vertical, uma dentro da outra (ou a janela com uma caixa que
 *    rola na vertical dentro), as duas com o que rolar. É o desenho que trava no iPhone.
 * 2. dedo-nao-chega (só Chromium, toque de verdade pelo CDP): arrasta pra cima no meio da tela até parar e confere que
 *    quem rola (a janela ou a maior caixa) chegou no fim.
 * 3. fora-de-alcance / coberto: com tudo rolado até o fim, nenhum botão, link, campo ou texto fica abaixo da área
 *    visível (barra de gesto) nem coberto por algo fixo.
 * 4. corpo-travado: html e body sem overflow hidden / position fixed / touch-action none no style.
 * 5. rodinha-esticada: todo spinner visível com largura == altura e até 40 px.
 * 6. largura-estourada: a página não pode rolar de lado (algo mais largo que a tela).
 *
 * Saída: lista de falhas, resultado-*.json e prints (da home sempre, e das páginas com falha) em
 * C:/projetos/so_testar/.studio/screenshots/flowtype/<dia>/rolagem/qa/ (ou SAIDA=<pasta>). Código 1 se algo falhou.
 */
const path = require('node:path')
const fs = require('node:fs')

const RAIZ = path.join(__dirname, '..')
const SQUAD = path.join(RAIZ, '..', '..')

function exigir(nome, ...lugares) {
  for (const l of lugares) {
    try {
      return require(l)
    } catch {}
  }
  throw new Error(`não achei ${nome} (procurei em ${lugares.join(', ')})`)
}
const { chromium, webkit, devices } = exigir('playwright', 'playwright', path.join(SQUAD, 'node_modules', 'playwright'), 'C:/projetos/so_testar/node_modules/playwright')

const BASE = (process.env.BASE || 'http://127.0.0.1:4321').replace(/\/+$/, '')
const DIA = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
const SAIDA = process.env.SAIDA || path.join(SQUAD, '.studio', 'screenshots', 'flowtype', DIA, 'rolagem', 'qa')
const SO = (process.env.SO || '').split(',').map((s) => s.trim()).filter(Boolean)
const MOTORES = process.env.MOTOR ? process.env.MOTOR.split(',').map((s) => s.trim()) : ['chromium', 'webkit']
const TAMANHOS = [
  { nome: '390x844', largura: 390, altura: 844, recorte: { top: 47, bottom: 34, left: 0, right: 0 } },
  { nome: '375x667', largura: 375, altura: 667, recorte: { top: 20, bottom: 0, left: 0, right: 0 } },
].filter((t) => !process.env.TAM || process.env.TAM.split(',').includes(t.nome))
const FAQS = process.env.FAQ ? process.env.FAQ.split(',').map((s) => s === '1') : [false, true]
const NAVEGADOR = { chromium, webkit }
const UA = (devices['iPhone 13'] || {}).userAgent

function rotas() {
  return [
    { nome: 'home', url: '/', print: true, faq: true },
    { nome: 'changelog', url: '/changelog' },
    { nome: 'licenca', url: '/license' },
    { nome: 'privacidade', url: '/privacy' },
    { nome: 'termos', url: '/terms' },
  ]
}

// ---------------------------------------------------------------------------------------------------- na página
/** Roda na página: mede quem rola, o que ficou fora de alcance com tudo rolado até o fim e o corpo travado. */
function medirNaPagina({ recorte }) {
  const W = innerWidth
  const H = innerHeight
  const cs = (el) => getComputedStyle(el)
  const FORA = '[role="dialog"], dialog[open], astro-dev-toolbar, #__qa-rolagem'
  function seletor(el) {
    if (el === document.scrollingElement) return 'janela'
    const partes = []
    for (let n = el, i = 0; n && n.nodeType === 1 && n !== document.body && i < 3; n = n.parentElement, i++) {
      let s = n.tagName.toLowerCase()
      const cls = [...n.classList].filter((c) => !/[:[\]/]/.test(c)).slice(0, 3)
      if (cls.length) s += '.' + cls.join('.')
      partes.unshift(s)
    }
    return partes.join(' > ')
  }
  const rotulo = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 40)
  const aparece = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const s = cs(n)
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) < 0.05 || n.getAttribute('aria-hidden') === 'true' || n.hasAttribute('inert')) return false
      if (n.tagName === 'DETAILS' && !n.open && n !== el && !el.closest('summary')) return false
    }
    const r = el.getBoundingClientRect()
    return r.width >= 2 && r.height >= 2
  }
  const rolaV = (el) => {
    if (el === document.scrollingElement) return el.scrollHeight > innerHeight + 1 && !/hidden|clip/.test(cs(document.body).overflowY + cs(document.documentElement).overflowY)
    return /(auto|scroll)/.test(cs(el).overflowY) && el.scrollHeight > el.clientHeight + 1
  }

  const roladores = [...document.querySelectorAll('body *')].filter((el) => rolaV(el) && !el.closest(FORA) && aparece(el) && el.clientHeight >= 40)
  if (rolaV(document.scrollingElement)) roladores.unshift(document.scrollingElement)
  const info = (el) => ({ sel: seletor(el), top: el === document.scrollingElement ? Math.round(scrollY) : Math.round(el.scrollTop), max: el === document.scrollingElement ? document.scrollingElement.scrollHeight - innerHeight : el.scrollHeight - el.clientHeight, alto: el === document.scrollingElement ? innerHeight : el.clientHeight })

  const falhas = []
  // 1. rolagem dentro de rolagem (vertical)
  for (const de of roladores)
    for (const fora of roladores)
      if (de !== fora && (fora === document.scrollingElement ? true : fora.contains(de)))
        falhas.push({ tipo: 'rolagem-dentro-de-rolagem', sel: `${seletor(de)} dentro de ${seletor(fora)}`, texto: `${de.scrollHeight - de.clientHeight}px dentro de ${fora === document.scrollingElement ? document.scrollingElement.scrollHeight - innerHeight : fora.scrollHeight - fora.clientHeight}px` })

  // 4. corpo travado
  for (const [nome, el] of [
    ['html', document.documentElement],
    ['body', document.body],
  ]) {
    const st = el.style
    if (/hidden|clip/.test(st.overflow + st.overflowY) || st.position === 'fixed' || st.touchAction === 'none') falhas.push({ tipo: 'corpo-travado', sel: nome, texto: `style="${el.getAttribute('style')}"` })
  }

  // 5. rodinha esticada
  for (const g of document.querySelectorAll('.girando, .spinner, .animate-spin, [class*="spinner"]')) {
    if (!aparece(g)) continue
    const r = g.getBoundingClientRect()
    if (Math.abs(r.width - r.height) > 1.5 || r.width > 40.5) falhas.push({ tipo: 'rodinha-esticada', sel: seletor(g), texto: `${Math.round(r.width)}x${Math.round(r.height)}` })
  }

  // 6. largura estourada (a página rola de lado)
  const larg = document.scrollingElement.scrollWidth
  if (larg > W + 1 && !/hidden|clip/.test(cs(document.body).overflowX + cs(document.documentElement).overflowX)) {
    const culpados = [...document.querySelectorAll('body *')]
      .filter((el) => {
        if (!aparece(el)) return false
        const r = el.getBoundingClientRect()
        if (r.right <= W + 1) return false
        for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) if (cs(n).overflowX !== 'visible') return false
        return true
      })
      .slice(0, 3)
      .map(seletor)
    falhas.push({ tipo: 'largura-estourada', sel: culpados.join(' | ') || 'janela', texto: `${larg}px numa tela de ${W}px` })
  }

  // 3. com tudo rolado até o fim: o que ficou abaixo da área visível ou coberto por algo fixo
  const limite = H - (recorte.bottom || 0)
  const interativo = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], summary'
  const candidatos = new Set()
  for (const el of document.querySelectorAll(interativo)) candidatos.add(el)
  const andar = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = andar.nextNode(); n; n = andar.nextNode()) if (n.textContent.trim() && n.parentElement && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(n.parentElement.tagName)) candidatos.add(n.parentElement.closest(interativo) || n.parentElement)
  const fixoDe = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) if (cs(n).position === 'fixed') return n
    return null
  }
  for (const el of candidatos) {
    if (el.closest(FORA) || !aparece(el) || fixoDe(el)) continue
    let r = el.getBoundingClientRect()
    if (!el.matches(interativo)) {
      const rg = document.createRange()
      rg.selectNodeContents(el)
      const t = rg.getBoundingClientRect()
      if (t.width >= 2 && t.height >= 2) r = t
    }
    // escondido de propósito: fora de um pai que corta (carrossel de lado, sanfona)
    let escondido = false
    let cortadoPor = null
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const s = cs(n)
      if (s.overflowY === 'visible' && s.overflowX === 'visible') continue
      const p = n.getBoundingClientRect()
      if (r.bottom <= p.top + 1 || r.right <= p.left + 1 || r.left >= p.right - 1) {
        escondido = true
        break
      }
      if (r.top >= p.bottom - 1) {
        if (/(auto|scroll)/.test(s.overflowY) || p.height > H * 0.4) cortadoPor = n
        else escondido = true
        break
      }
    }
    if (escondido) continue
    if (r.bottom <= 0) continue // já passou (rolou pra cima dele)
    if (cortadoPor || r.bottom > limite + 1) {
      if (!cortadoPor && r.top >= limite - 4 && r.height < 6) continue
      falhas.push({ tipo: 'fora-de-alcance', sel: seletor(el), texto: rotulo(el), y: Math.round(r.top), h: Math.round(r.height), por: cortadoPor ? `cortado por ${seletor(cortadoPor)}` : `abaixo de ${limite}px` })
      continue
    }
    const cx = Math.min(Math.max(r.left + r.width / 2, 1), W - 1)
    const cy = Math.min(Math.max(r.top + Math.min(r.height / 2, 20), 1), H - 1)
    const hit = document.elementFromPoint(cx, cy)
    if (!hit || hit === el || el.contains(hit) || hit.contains(el) || hit.closest(FORA)) continue
    const cobre = fixoDe(hit)
    if (cobre && !cobre.contains(el)) falhas.push({ tipo: 'coberto', sel: seletor(el), texto: rotulo(el), y: Math.round(r.top), h: Math.round(r.height), por: seletor(cobre) })
  }
  return { roladores: roladores.map(info), falhas }
}

function rolarTudoProFim() {
  for (const el of document.querySelectorAll('*')) {
    const s = getComputedStyle(el)
    if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1) el.scrollTop = el.scrollHeight
  }
  window.scrollTo(0, document.documentElement.scrollHeight)
}

/** Quem rola embaixo do dedo: a maior caixa que rola na vertical, ou a janela se nenhuma rola. */
function quemRola() {
  let melhor = null
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el)
    if (!/(auto|scroll)/.test(s.overflowY) || el.scrollHeight <= el.clientHeight + 1 || el.closest('[role="dialog"], astro-dev-toolbar')) continue
    const r = el.getBoundingClientRect()
    const area = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) * r.width
    if (area > innerWidth * innerHeight * 0.3 && (!melhor || area > melhor.area)) melhor = { area, el, r }
  }
  if (melhor) {
    const { r, el } = melhor
    const top = Math.max(r.top, 0)
    const bottom = Math.min(r.bottom, innerHeight)
    return { sel: el.className, top: Math.round(el.scrollTop), max: el.scrollHeight - el.clientHeight, x: Math.round(r.left + r.width * 0.3), y0: Math.round(top + (bottom - top) * 0.8), y1: Math.round(top + (bottom - top) * 0.2) }
  }
  const se = document.scrollingElement
  return { sel: 'janela', top: Math.round(scrollY), max: se.scrollHeight - innerHeight, x: Math.round(innerWidth * 0.3), y0: Math.round(innerHeight * 0.8), y1: Math.round(innerHeight * 0.2) }
}

const posicoes = () => JSON.stringify([Math.round(scrollY), ...[...document.querySelectorAll('body *')].filter((el) => el.scrollTop > 0).map((el) => Math.round(el.scrollTop))])

/** WebKit não tem o recorte pelo CDP: env(safe-area-inset-*) vira o valor do aparelho direto no CSS. */
const ENV_RECORTE = String.raw`env\(\s*safe-area-inset-(top|bottom|left|right)\s*(,[^()]*(\([^()]*\))?[^()]*)?\)`
async function recorteNoCss(page, recorte) {
  const troca = (t) => t.replace(new RegExp(ENV_RECORTE, 'g'), (_, k) => `${recorte[k] ?? 0}px`)
  await page.route(/\.css(\?|$)/, async (route) => {
    try {
      const res = await route.fetch()
      const headers = { ...res.headers(), 'content-type': 'text/css; charset=utf-8' }
      delete headers['content-length']
      delete headers['content-encoding']
      await route.fulfill({ status: res.status(), headers, body: troca(await res.text()) })
    } catch {
      await route.continue().catch(() => {})
    }
  })
}

async function conferirTela(ctx, tela, tam, motor, faq, nome) {
  const page = await ctx.newPage()
  const linha = { tela: nome, url: tela.url, falhas: [], roladores: null, erro: null }
  try {
    let cdp = null
    if (motor === 'chromium') {
      cdp = await ctx.newCDPSession(page)
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: tam.recorte }).catch(() => {})
    } else await recorteNoCss(page, tam.recorte)
    await page.goto(BASE + tela.url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    // a barra de ferramentas do `astro dev` não existe no site publicado
    await page.addStyleTag({ content: 'astro-dev-toolbar { display: none !important; }' }).catch(() => {})
    await page.waitForTimeout(800)
    if (faq) {
      const ultima = page.locator('[data-faq-item] summary').last()
      if (await ultima.count()) {
        await ultima.scrollIntoViewIfNeeded()
        await ultima.click()
        await page.waitForTimeout(400)
        await page.evaluate(() => window.scrollTo(0, 0))
      }
    }
    // 2. o dedo de verdade (Chromium): arrasta até parar
    if (cdp) {
      let antes = null
      let parados = 0
      for (let i = 0; i < 80 && parados < 3; i++) {
        const p = await page.evaluate(quemRola)
        p.x = Math.round(p.x * [1, 1.6, 0.5][parados])
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y0 }] })
        for (let k = 1; k <= 10; k++) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y0 + ((p.y1 - p.y0) * k) / 10 }] })
          await page.waitForTimeout(12)
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await page.waitForTimeout(350)
        const agora = await page.evaluate(posicoes)
        parados = agora === antes ? parados + 1 : 0
        antes = agora
      }
      const dedo = await page.evaluate(quemRola)
      if (dedo.top < dedo.max - 2) linha.falhas.push({ tipo: 'dedo-nao-chega', sel: dedo.sel, texto: `parou em ${dedo.top} de ${dedo.max}` })
    }
    for (let i = 0, antes = null; i < 6; i++) {
      await page.evaluate(rolarTudoProFim)
      await page.waitForTimeout(250)
      const agora = await page.evaluate(posicoes)
      if (agora === antes) break
      antes = agora
    }
    const med = await page.evaluate(medirNaPagina, { recorte: tam.recorte })
    linha.roladores = med.roladores
    linha.falhas.push(...med.falhas)
    if (tela.print || linha.falhas.length) await page.screenshot({ path: path.join(SAIDA, `${nome}-fim.png`) })
  } catch (e) {
    linha.erro = String(e.message || e).split('\n')[0].slice(0, 160)
  } finally {
    await page.close().catch(() => {})
  }
  return linha
}

// ---------------------------------------------------------------------------------------------------- roteiro
async function main() {
  fs.mkdirSync(SAIDA, { recursive: true })
  let lista = rotas()
  if (SO.length) lista = lista.filter((t) => SO.some((s) => t.nome.includes(s)))
  console.log(`Rolagem do site em ${BASE}: ${lista.length} páginas x ${MOTORES.join('/')} x ${TAMANHOS.map((t) => t.nome).join('/')} x FAQ ${FAQS.map((f) => (f ? 'aberto' : 'fechado')).join('/')}`)
  const resultado = []
  for (const motor of MOTORES) {
    const nav = await NAVEGADOR[motor].launch()
    for (const tam of TAMANHOS) {
      const ctx = await nav.newContext({ viewport: { width: tam.largura, height: tam.altura }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', userAgent: UA, reducedMotion: 'reduce', serviceWorkers: 'block' })
      for (const tela of lista)
        for (const faq of FAQS) {
          if (faq && !tela.faq) continue
          const nome = `${tela.nome}-${tam.nome}${faq ? '-faq-aberto' : ''}-${motor}`
          const linha = await conferirTela(ctx, tela, tam, motor, faq, nome)
          linha.motor = motor
          resultado.push(linha)
          const st = linha.erro ? 'ERRO ' : linha.falhas.length ? 'FALHA' : 'ok   '
          const quem = linha.roladores?.map((r) => `${r.sel} ${r.top}/${r.max}`).join(', ') || 'nada rola'
          console.log(`${st} ${nome}  [rola: ${quem}]${linha.erro ? ` ${linha.erro}` : ''}`)
          for (const f of linha.falhas.slice(0, 8)) console.log(`        ${f.tipo}: ${f.sel}${f.texto ? ` "${f.texto}"` : ''}${f.y != null ? ` em y${f.y}` : ''}${f.por ? `, ${f.por}` : ''}`)
          if (linha.falhas.length > 8) console.log(`        ... e mais ${linha.falhas.length - 8} (resultado.json)`)
        }
      await ctx.close()
    }
    await nav.close()
  }
  const comFalha = resultado.filter((r) => r.erro || r.falhas.length)
  console.log(`\n${resultado.length} conferências, ${comFalha.length} com falha. Prints e resultado.json em ${SAIDA}`)
  fs.writeFileSync(path.join(SAIDA, `resultado-${MOTORES.join('-')}.json`), JSON.stringify({ base: BASE, dia: DIA, resultado }, null, 2))
  process.exitCode = comFalha.length ? 1 : 0
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
