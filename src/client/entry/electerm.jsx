import { createRoot } from 'react-dom/client'
import 'antd/dist/reset.css'
import '@fontsource/maple-mono/index.css'
import Main from '../components/main/index.jsx'

if (import.meta.hot) {
  const logNavigation = event => console.warn('[session-diagnostics] ' + event)
  import.meta.hot.on('vite:beforeFullReload', () => logNavigation('vite-before-full-reload'))
  import.meta.hot.on('vite:ws:disconnect', () => logNavigation('vite-ws-disconnect'))
  const navigation = performance.getEntriesByType('navigation')[0]
  logNavigation('navigation-type ' + (navigation?.type || 'unknown'))
}

const rootElement = createRoot(document.getElementById('container'))
rootElement.render(
  <Main />
)
