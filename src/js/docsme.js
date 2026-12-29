/*
 * Docsme 主题适配页的无刷新初始化。
 *
 * Docsme 自带的目录生成只在 DOMContentLoaded 执行一次，这里接管目录：
 * 每次无刷新导航后按新的正文重建目录、重新绑定滚动高亮，并补渲染 KaTeX 公式。
 * 侧栏和目录抽屉的 Alpine 绑定由 Docsme 脚本的 MutationObserver 自动处理。
 */
(function () {
  const TOC_CONTENT = '[data-toc-content]'
  const TOC_CONTAINER = '[data-toc-container]'
  const TOC_LIST = '[data-toc-list]'
  const HEADING_SELECTOR = 'h1, h2, h3, h4'

  let tocScrollHandler = null
  let tocResizeHandler = null
  let tocFrame = null

  const clearTocRuntime = () => {
    if (tocFrame !== null) {
      window.cancelAnimationFrame(tocFrame)
      tocFrame = null
    }
    if (tocScrollHandler) {
      window.removeEventListener('scroll', tocScrollHandler)
      tocScrollHandler = null
    }
    if (tocResizeHandler) {
      window.removeEventListener('resize', tocResizeHandler)
      tocResizeHandler = null
    }
  }

  const closeTocDrawer = () => {
    if (!document.querySelector('.dm-toc--show')) return
    const backdrop = document.querySelector('.dm-toc-backdrop')
    if (backdrop) backdrop.click()
  }

  const ensureHeadingId = (heading, index) => {
    if (heading.id) return heading.id
    let id = 'dm-heading-' + (index + 1)
    let suffix = 1
    while (document.getElementById(id)) {
      id = 'dm-heading-' + (index + 1) + '-' + (suffix++)
    }
    heading.id = id
    return id
  }

  const buildTocList = (headings) => {
    const root = document.createElement('ol')
    root.className = 'toc-list'
    const stack = [{ level: 0, list: root, li: null }]

    headings.forEach((heading, index) => {
      const level = parseInt(heading.tagName.slice(1), 10) || 2
      while (stack.length > 1 && level <= stack[stack.length - 1].level) {
        stack.pop()
      }
      const parent = stack[stack.length - 1]
      if (parent.li && !parent.list.parentNode) {
        parent.li.appendChild(parent.list)
      }

      const id = ensureHeadingId(heading, index)
      const li = document.createElement('li')
      li.className = 'toc-list-item'

      const link = document.createElement('a')
      link.className = 'toc-link node-name--H' + level
      link.setAttribute('href', '#' + encodeURIComponent(id))
      link.textContent = heading.textContent.trim()
      link.addEventListener('click', closeTocDrawer)
      li.appendChild(link)
      parent.list.appendChild(li)

      const childList = document.createElement('ol')
      childList.className = 'toc-list'
      stack.push({ level: level, list: childList, li: li })
    })

    return root
  }

  const getScrollOffset = (heading) => {
    if (heading && window.getComputedStyle) {
      const margin = parseFloat(window.getComputedStyle(heading).scrollMarginTop)
      if (margin > 0) return margin + 4
    }
    const navbar = document.querySelector('header.navbar')
    const height = navbar ? navbar.getBoundingClientRect().height : 0
    return height + 24
  }

  const readShikiString = (code, name) => {
    const pattern = new RegExp(name + ':\\s*([\'"])([^\'"]*)\\1')
    const match = code.match(pattern)
    return match ? match[2] : ''
  }

  const readShikiExcluded = (code) => {
    const match = code.match(/excludedLanguages:\s*\[([^\]]*)\]/)
    if (!match) return []
    const result = []
    const pattern = /['"]([^'"]*)['"]/g
    let item = pattern.exec(match[1])
    while (item !== null) {
      result.push(item[1])
      item = pattern.exec(match[1])
    }
    return result
  }

  const getShikiConfig = () => {
    const scripts = document.querySelectorAll('script[type="module"]')
    for (const script of scripts) {
      const code = script.textContent || ''
      if (code.indexOf('renderCodeBlock') === -1) continue
      const lightTheme = readShikiString(code, 'lightTheme')
      if (!lightTheme) continue
      return {
        lightTheme: lightTheme,
        darkTheme: readShikiString(code, 'darkTheme') || lightTheme,
        variant: readShikiString(code, 'variant') || 'simple',
        fontSize: readShikiString(code, 'fontSize') || '0.875em',
        excludedLanguages: readShikiExcluded(code),
      }
    }
    return null
  }

  const getCodeLanguage = (code) => {
    const prefixes = ['language-', 'lang-']
    const classNames = code.classList ? Array.from(code.classList) : []
    for (const className of classNames) {
      for (const prefix of prefixes) {
        if (className.indexOf(prefix) === 0) {
          return className.slice(prefix.length).toLowerCase()
        }
      }
    }
    return ''
  }

  /*
   * Shiki 插件只在自己的 pjax:complete 回调里渲染额外路径的代码块，
   * 首次无刷新进入文档页时回调还没注册，Swup 下也不会触发该事件。
   * 这里复用插件注入的配置和已注册的 shiki-code 元素补齐渲染，已包裹的代码块不会重复处理。
   */
  const renderShiki = () => {
    if (!document.documentElement.classList.contains('docsme-page')) return
    if (typeof customElements === 'undefined' || typeof customElements.get !== 'function') return
    const config = getShikiConfig()
    if (!config) return
    if (!customElements.get('shiki-code')) {
      if (typeof customElements.whenDefined === 'function') {
        customElements.whenDefined('shiki-code').then(renderShiki).catch(function () {})
      }
      return
    }
    const excluded = config.excludedLanguages.map((lang) => lang.toLowerCase())
    const codes = Array.from(document.querySelectorAll('.column-main pre > code')).filter((code) => {
      if (code.closest('shiki-code')) return false
      const language = getCodeLanguage(code)
      return !language || excluded.indexOf(language) === -1
    })
    if (codes.length === 0) return
    codes.forEach((code) => {
      const pre = code.parentElement
      const parent = pre && pre.parentElement
      if (!pre || !parent) return
      const wrapper = document.createElement('shiki-code')
      wrapper.setAttribute('light-theme', config.lightTheme)
      wrapper.setAttribute('dark-theme', config.darkTheme)
      wrapper.setAttribute('variant', config.variant)
      wrapper.setAttribute('font-size', config.fontSize)
      parent.insertBefore(wrapper, pre)
      wrapper.appendChild(pre)
    })
  }

  const renderKatex = () => {
    if (!document.documentElement.classList.contains('docsme-page')) return
    if (typeof window.katex === 'undefined' || window.katex === null) return
    document.querySelectorAll('[math-inline], [math-display]').forEach((el) => {
      if (el.querySelector('.katex')) return
      const source = el.textContent
      if (!source || !source.trim()) return
      try {
        window.katex.render(source, el, {
          displayMode: el.hasAttribute('math-display'),
          throwOnError: false,
        })
      } catch (e) {
        /* 单个公式渲染失败不影响页面其他内容 */
      }
    })
  }

  const initDocsmeToc = () => {
    clearTocRuntime()

    const content = document.querySelector(TOC_CONTENT)
    const container = document.querySelector(TOC_CONTAINER)
    const list = document.querySelector(TOC_LIST)
    if (!content || !container || !list) return

    const headings = Array.from(content.querySelectorAll(HEADING_SELECTOR))
    container.classList.toggle('dm-toc--empty', headings.length === 0)
    if (headings.length === 0) {
      list.innerHTML = ''
      return
    }

    list.innerHTML = ''
    list.appendChild(buildTocList(headings))

    const links = Array.from(list.querySelectorAll('.toc-link'))
    const headingForLink = new Map()
    links.forEach((link, index) => {
      if (headings[index]) headingForLink.set(link, headings[index])
    })

    const setActive = (activeHeading) => {
      links.forEach((link) => {
        const active = headingForLink.get(link) === activeHeading
        link.classList.toggle('is-active-link', active)
        if (link.parentElement) {
          link.parentElement.classList.toggle('is-active-li', active)
        }
      })
    }

    const updateActive = () => {
      tocFrame = null
      if (headings.length === 0) return
      const offset = getScrollOffset(headings[0])
      let current = headings[0]
      for (let i = 0; i < headings.length; i++) {
        if (headings[i].getBoundingClientRect().top <= offset) {
          current = headings[i]
        } else {
          break
        }
      }
      const doc = document.documentElement
      if (doc.scrollHeight > window.innerHeight && window.innerHeight + window.scrollY >= doc.scrollHeight - 2) {
        current = headings[headings.length - 1]
      }
      setActive(current)
    }

    const onScroll = () => {
      if (tocFrame !== null) return
      tocFrame = window.requestAnimationFrame(updateActive)
    }

    tocScrollHandler = onScroll
    tocResizeHandler = onScroll
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    updateActive()
  }

  /*
   * 移动端抽屉打开时点击文档链接，抽屉的 Alpine store 仍会保持打开。
   * 通过遮罩上已有的点击指令把 store 关掉，比直接操作 DOM class 更可靠。
   */
  window.docsmeCloseDrawers = function () {
    if (document.querySelector('.dm-sidebar--show')) {
      const backdrop = document.querySelector('.dm-sidebar-backdrop')
      if (backdrop) backdrop.click()
    }
    closeTocDrawer()
  }

  window.docsmePjax = function () {
    initDocsmeToc()
    renderShiki()
    renderKatex()
  }

  const start = () => {
    initDocsmeToc()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start)
  } else {
    start()
  }
})()
