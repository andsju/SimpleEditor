import { invoke } from '@tauri-apps/api/core'
import ace from 'ace-builds'
import 'ace-builds/src-noconflict/mode-html'
import 'ace-builds/src-noconflict/mode-css'
import 'ace-builds/src-noconflict/theme-github_dark'
import 'ace-builds/src-noconflict/theme-github'

let currentFile = null
let isDarkTheme = true
let previewPort = null
let debounceTimer = null

// ── Editor-initiering ──────────────────────────────────────────────
const editor = ace.edit('editor')
editor.setTheme('ace/theme/github_dark')
editor.session.setMode('ace/mode/html')
editor.session.setUseWorker(false) // Inaktivera bakgrundsanalys
editor.setOptions({
  enableBasicAutocompletion: false,
  enableSnippets: false,
  enableLiveAutocompletion: false,
  showPrintMargin: false,
  fontSize: '14px',
  tabSize: 2,
  useSoftTabs: true,
  wrap: false,
  scrollPastEnd: 0.5,
})

// ── Förhandsvisning ────────────────────────────────────────────────
async function initPreview() {
  try {
    previewPort = await invoke('get_preview_port')
    reloadPreview()
  } catch (e) {
    console.error('Kunde inte hämta förhandsvisningsport:', e)
  }
}

function reloadPreview() {
  if (!previewPort) return
  const iframe = document.getElementById('preview')
  // Lägg till timestamp för att tvinga omladdning
  iframe.src = `http://localhost:${previewPort}/?t=${Date.now()}`
}

// Uppdatera innehåll och ladda om förhandsvisningen vid ändring
editor.session.on('change', () => {
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(async () => {
    try {
      await invoke('update_preview', { content: editor.getValue() })
      reloadPreview()
    } catch (e) {
      console.error('Förhandsvisningsfel:', e)
    }
  }, 400)
})

document.getElementById('btn-reload-preview').addEventListener('click', async () => {
  await invoke('update_preview', { content: editor.getValue() })
  reloadPreview()
})

// ── Filoperationer ─────────────────────────────────────────────────
async function openFile() {
  try {
    const result = await invoke('open_file')
    if (!result) return
    const [path, content] = result
    currentFile = path
    setFilename(path)
    editor.setValue(content, -1) // -1 = flytta markör till start
    editor.session.setMode(path.endsWith('.css') ? 'ace/mode/css' : 'ace/mode/html')
    await invoke('update_preview', { content })
    reloadPreview()
  } catch (e) {
    if (e !== 'Ingen fil vald') console.error('Öppningsfel:', e)
  }
}

async function saveFile() {
  if (!currentFile) {
    await saveFileAs()
    return
  }
  try {
    await invoke('save_file', { path: currentFile, content: editor.getValue() })
  } catch (e) {
    console.error('Sparningsfel:', e)
  }
}

async function saveFileAs() {
  try {
    const result = await invoke('save_file_as', { content: editor.getValue() })
    if (!result) return
    currentFile = result
    setFilename(result)
  } catch (e) {
    if (e !== 'Ingen fil vald') console.error('Sparningsfel:', e)
  }
}

function setFilename(path) {
  const name = path.replace(/\\/g, '/').split('/').pop()
  document.getElementById('filename').textContent = name
}

document.getElementById('btn-open').addEventListener('click', openFile)
document.getElementById('btn-save').addEventListener('click', saveFile)
document.getElementById('btn-save-as').addEventListener('click', saveFileAs)

// ── Tangentbordsgenvägar ───────────────────────────────────────────
document.addEventListener('keydown', async (e) => {
  const ctrl = e.ctrlKey || e.metaKey
  if (!ctrl) return

  if (e.key === 's' && e.shiftKey) {
    e.preventDefault()
    await saveFileAs()
  } else if (e.key === 's') {
    e.preventDefault()
    await saveFile()
  } else if (e.key === 'o') {
    e.preventDefault()
    await openFile()
  }
})

// ── Tema-växling ───────────────────────────────────────────────────
document.getElementById('btn-theme').addEventListener('click', () => {
  isDarkTheme = !isDarkTheme
  document.body.classList.toggle('dark', isDarkTheme)
  document.body.classList.toggle('light', !isDarkTheme)
  editor.setTheme(isDarkTheme ? 'ace/theme/github_dark' : 'ace/theme/github')
  document.getElementById('btn-theme').textContent = isDarkTheme ? '☀ Ljust tema' : '☾ Mörkt tema'
})

// ── Dragbar avdelare ───────────────────────────────────────────────
const divider = document.getElementById('divider')
const editorPane = document.getElementById('editor-pane')
const previewPane = document.getElementById('preview-pane')

let isDragging = false
let startX = 0
let startEditorWidth = 0

divider.addEventListener('mousedown', (e) => {
  isDragging = true
  startX = e.clientX
  startEditorWidth = editorPane.getBoundingClientRect().width
  divider.classList.add('dragging')
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
})

document.addEventListener('mousemove', (e) => {
  if (!isDragging) return
  const delta = e.clientX - startX
  const newWidth = Math.max(200, startEditorWidth + delta)
  editorPane.style.flex = 'none'
  editorPane.style.width = `${newWidth}px`
  editor.resize()
})

document.addEventListener('mouseup', () => {
  if (!isDragging) return
  isDragging = false
  divider.classList.remove('dragging')
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
})

// ── Start ──────────────────────────────────────────────────────────
initPreview()
