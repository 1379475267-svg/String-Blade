import Phaser from 'phaser'
import { AudioChordDetector, type ChordName, chordOrder } from '../game/audio/AudioChordDetector'
import { MidiChordInput } from '../game/input/MidiChordInput'
import type { Difficulty } from '../game/music/ChordLibrary'
import { BattleScene } from '../game/scenes/BattleScene'
import { createLayout } from '../ui/createLayout'
import { HudController } from '../ui/HudController'

const requireElement = <T extends HTMLElement>(selector: string): T => {
  const element = document.querySelector<T>(selector)
  if (!element) {
    throw new Error(`Missing UI element: ${selector}`)
  }
  return element
}

export const bootstrap = () => {
  const root = requireElement<HTMLDivElement>('#app')
  createLayout(root)

  const detector = new AudioChordDetector()
  const hud = new HudController()
  let battleScene: BattleScene | null = null
  const midiInput = new MidiChordInput((chord) => {
    battleScene?.triggerChord(chord, true)
  })

  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#101722',
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: '100%',
      height: '100%',
    },
    render: {
      antialias: true,
      roundPixels: false,
    },
    scene: [
      new BattleScene({
        onHudChange: (state) =>
          hud.update(state, {
            micMessage: detector.message,
            micState: detector.state,
            midiMessage: midiInput.message,
            midiState: midiInput.state,
            calibrationMessage: detector.calibrationStatus.message,
          }),
      }),
    ],
  }

  const phaserGame = new Phaser.Game(config)

  phaserGame.events.once(Phaser.Core.Events.READY, () => {
    battleScene = phaserGame.scene.getScene('BattleScene') as BattleScene
    phaserGame.canvas.setAttribute('role', 'img')
    phaserGame.canvas.setAttribute(
      'aria-label',
      'String Blade battle stage. Use the chord controls, number keys, microphone, or MIDI to play.',
    )
  })

  const stopControls = bindControls(detector, midiInput, () => battleScene)
  const stopAudioSync = syncAudioToScene(detector, () => battleScene)
  let cleanedUp = false
  const cleanup = () => {
    if (cleanedUp) {
      return
    }

    cleanedUp = true
    stopControls()
    stopAudioSync()
    void detector.stop()
    phaserGame.destroy(true)
  }
  const handlePageHide = (event: PageTransitionEvent) => {
    if (!event.persisted) {
      cleanup()
    }
  }

  window.addEventListener('pagehide', handlePageHide, { once: true })
  return cleanup
}

const bindControls = (
  detector: AudioChordDetector,
  midiInput: MidiChordInput,
  getBattleScene: () => BattleScene | null,
) => {
  requireElement<HTMLButtonElement>('#micButton').addEventListener('click', () => {
    void detector.start()
  })
  requireElement<HTMLButtonElement>('#midiButton').addEventListener('click', () => {
    void midiInput.start()
  })

  for (const chord of chordOrder) {
    requireElement<HTMLButtonElement>(`#pad${chord}`).addEventListener('click', () =>
      getBattleScene()?.triggerChord(chord, true),
    )
    requireElement<HTMLButtonElement>(`#cal${chord}`).addEventListener('click', () => detector.startCalibration(chord))
  }

  requireElement<HTMLButtonElement>('#modeDuel').addEventListener('click', () => {
    getBattleScene()?.setMode('duel')
    requireElement<HTMLButtonElement>('#modeDuel').classList.add('is-selected')
    requireElement<HTMLButtonElement>('#modeProgression').classList.remove('is-selected')
  })
  requireElement<HTMLButtonElement>('#modeProgression').addEventListener('click', () => {
    getBattleScene()?.setMode('progression')
    requireElement<HTMLButtonElement>('#modeProgression').classList.add('is-selected')
    requireElement<HTMLButtonElement>('#modeDuel').classList.remove('is-selected')
  })
  const difficultySelect = requireElement<HTMLSelectElement>('#difficultySelect')
  difficultySelect.addEventListener('change', () => {
    const difficulty = difficultySelect.value as Difficulty
    getBattleScene()?.setDifficulty(difficulty)
  })
  requireElement<HTMLButtonElement>('#pauseButton').addEventListener('click', () => {
    getBattleScene()?.togglePaused()
  })
  requireElement<HTMLButtonElement>('#restartButton').addEventListener('click', () => {
    getBattleScene()?.restartRun()
  })

  bindOnboarding(detector, midiInput)

  const handleKeyboardShortcut = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return
    }
    const target = event.target as HTMLElement | null
    if (
      target?.matches('button, input, select, textarea') ||
      target?.isContentEditable ||
      document.querySelector<HTMLDialogElement>('#onboarding')?.open
    ) {
      return
    }

    const chordIndex = Number(event.key) - 1
    if (Number.isInteger(chordIndex) && chordIndex >= 0 && chordIndex < chordOrder.length) {
      event.preventDefault()
      getBattleScene()?.triggerChord(chordOrder[chordIndex], true)
      return
    }
    if (event.key.toLowerCase() === 'p') {
      event.preventDefault()
      getBattleScene()?.togglePaused()
    } else if (event.key.toLowerCase() === 'r') {
      event.preventDefault()
      getBattleScene()?.restartRun()
    }
  }
  window.addEventListener('keydown', handleKeyboardShortcut)
  return () => window.removeEventListener('keydown', handleKeyboardShortcut)
}

const bindOnboarding = (detector: AudioChordDetector, midiInput: MidiChordInput) => {
  const onboarding = requireElement<HTMLDialogElement>('#onboarding')
  const manualButton = requireElement<HTMLButtonElement>('#onboardingManual')
  const micButton = requireElement<HTMLButtonElement>('#onboardingMic')
  const midiButton = requireElement<HTMLButtonElement>('#onboardingMidi')
  const startButton = requireElement<HTMLButtonElement>('#startGameButton')
  const storageKey = 'string-blade-onboarding-seen-v2'
  const choices = [manualButton, micButton, midiButton]
  let selectedInput: 'manual' | 'mic' | 'midi' = 'manual'

  const selectInput = (input: typeof selectedInput) => {
    selectedInput = input
    const selectedButton = input === 'manual' ? manualButton : input === 'mic' ? micButton : midiButton
    for (const button of choices) {
      const isSelected = button === selectedButton
      button.setAttribute('aria-pressed', String(isSelected))
      const state = button.querySelector<HTMLElement>('.choice-state')
      if (state) {
        state.textContent = isSelected ? 'Selected' : 'Choose'
      }
    }
    startButton.textContent =
      input === 'manual' ? 'Start manual run' : input === 'mic' ? 'Connect mic and play' : 'Connect MIDI and play'
  }

  const dismissOnboarding = () => {
    if (onboarding.open) {
      onboarding.close()
    }
    try {
      localStorage.setItem(storageKey, 'true')
    } catch {
      // Ignore storage failures in strict privacy modes.
    }
  }

  const startSelectedInput = async () => {
    startButton.disabled = true
    startButton.setAttribute('aria-busy', 'true')
    startButton.textContent = selectedInput === 'manual' ? 'Starting run' : 'Connecting input'
    if (selectedInput === 'mic') {
      await detector.start()
    } else if (selectedInput === 'midi') {
      await midiInput.start()
    }
    dismissOnboarding()
  }

  try {
    if (localStorage.getItem(storageKey) === 'true') {
      return
    }
  } catch {
    // Leave onboarding visible when storage cannot be read.
  }

  manualButton.addEventListener('click', () => selectInput('manual'))
  micButton.addEventListener('click', () => selectInput('mic'))
  midiButton.addEventListener('click', () => selectInput('midi'))
  startButton.addEventListener('click', () => {
    void startSelectedInput()
  })
  onboarding.addEventListener('click', (event) => {
    if (event.target !== onboarding) {
      return
    }
    const bounds = onboarding.getBoundingClientRect()
    const clickedOutside =
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    if (clickedOutside) {
      onboarding.close()
    }
  })

  onboarding.showModal()
  manualButton.focus()
}

const syncAudioToScene = (detector: AudioChordDetector, getBattleScene: () => BattleScene | null) => {
  // Audio frames are polled from the browser and pushed into Phaser at most 30 times per second.
  let animationFrameId = 0
  let stopped = false
  let lastSyncAt = 0
  const syncIntervalMs = 1000 / 30
  const sync = (now: number) => {
    if (stopped) {
      return
    }

    animationFrameId = requestAnimationFrame(sync)
    if (detector.state !== 'ready' || now - lastSyncAt < syncIntervalMs) {
      return
    }
    lastSyncAt = now

    const detection = detector.read()
    const battleScene = getBattleScene()
    battleScene?.setAudioData({
      detected: detection.chord,
      confidence: detection.confidence,
      volume: detection.volume,
      spectrum: detection.spectrum,
      waveform: detection.waveform,
    })

    if (detection.chord) {
      battleScene?.triggerChord(detection.chord as ChordName, false)
    }

  }

  animationFrameId = requestAnimationFrame(sync)
  return () => {
    stopped = true
    cancelAnimationFrame(animationFrameId)
  }
}
