import './style.css'
import { App } from './ui/app'

const root = document.getElementById('app')
if (root) {
  const app = new App(root)
  // Handy for poking at the game from the dev console; not included in production builds.
  if (import.meta.env.DEV) (window as unknown as { __app: App }).__app = app
}
