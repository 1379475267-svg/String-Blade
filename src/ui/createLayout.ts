import { chordOrder } from '../game/audio/AudioChordDetector'

const chordButtons = chordOrder
  .map(
    (chord, index) => `
      <button
        id="pad${chord}"
        type="button"
        aria-label="Play ${chord} chord manually"
        aria-keyshortcuts="${index + 1}"
      >
        <span>${chord}</span><small>Key ${index + 1}</small>
      </button>`,
  )
  .join('')

const calibrationButtons = chordOrder
  .map((chord) => `<button id="cal${chord}" type="button" aria-label="Calibrate ${chord} chord">Cal ${chord}</button>`)
  .join('')

export const createLayout = (root: HTMLElement) => {
  root.innerHTML = `
    <main class="game-shell" data-paused="false">
      <section class="stage" aria-label="String Blade battle arena">
        <div id="game"></div>
        <div class="topbar">
          <div class="brand">
            <span class="brand-mark"></span>
            <div>
              <h1>String Blade</h1>
              <span class="subtitle">Phaser Chord Combat</span>
            </div>
          </div>
          <div class="stats" aria-label="battle status">
            <span><small>Score</small><strong id="score">0</strong></span>
            <span><small>Combo</small><strong id="combo">0x</strong></span>
            <span><small>Wave</small><strong id="wave">1</strong></span>
          </div>
        </div>
        <div class="pause-overlay" aria-hidden="true">Paused</div>
        <div class="best-panel" aria-label="best run">
          <span>Best</span>
          <strong id="bestScore">0</strong>
          <small>Wave <b id="bestWave">1</b> / Combo <b id="bestCombo">0x</b></small>
        </div>
        <div class="target-panel" aria-label="target chord">
          <span>Attack</span>
          <strong id="target">C</strong>
          <em>strike chord</em>
          <span>Guard</span>
          <strong id="defense">G</strong>
          <em>parry chord</em>
        </div>
        <div class="progression-panel" aria-label="chord progression">
          <span id="levelName">Duel Mode</span>
          <div id="progressionSteps" class="progression-steps"></div>
          <div
            id="rhythmMeter"
            class="rhythm-meter"
            role="progressbar"
            aria-label="rhythm window"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow="100"
            aria-valuetext="Ready"
          >
            <span class="good-zone"></span>
            <span class="perfect-zone"></span>
            <i></i>
          </div>
          <strong id="rhythmRating" class="rhythm-rating">Ready</strong>
        </div>
      </section>

      <aside class="control-panel" aria-label="audio controls">
        <div class="mode-panel">
          <div class="panel-header compact">
            <span>Game Mode</span>
            <strong id="modeLabel">Duel</strong>
          </div>
          <div class="segmented-control" role="group" aria-label="game mode">
            <button id="modeDuel" type="button" class="is-selected" aria-pressed="true">Duel</button>
            <button id="modeProgression" type="button" aria-pressed="false">Progression</button>
          </div>
          <select id="difficultySelect" aria-label="difficulty">
            <option value="easy">Easy</option>
            <option value="normal">Normal</option>
            <option value="hard">Hard</option>
          </select>
          <div class="run-controls">
            <button id="pauseButton" type="button" aria-keyshortcuts="P">Pause</button>
            <button id="restartButton" type="button" aria-keyshortcuts="R">Restart</button>
            <strong id="pauseState">Live</strong>
          </div>
        </div>
        <div class="panel-header">
          <span>Audio Core</span>
          <strong id="micState" data-state="idle" role="status" aria-live="polite">Mic off</strong>
        </div>
        <div class="input-actions" aria-label="input connections">
          <button id="micButton" class="primary-action" type="button" data-state="idle" aria-busy="false">
            <span class="button-icon" aria-hidden="true"></span>
            <span id="micButtonLabel">Start mic</span>
          </button>
          <button id="midiButton" class="secondary-action" type="button" data-state="idle" aria-busy="false">
            <span class="button-icon" aria-hidden="true"></span>
            <span id="midiButtonLabel">Start MIDI</span>
          </button>
        </div>
        <div class="meter-grid">
          <span>MIDI</span><strong id="midiState" data-state="idle" role="status" aria-live="polite">MIDI off</strong>
          <span>Cal</span><strong id="calibrationState">Calibration off</strong>
          <span>State</span><strong id="battleStatus" role="status" aria-live="polite">C attack / G guard</strong>
          <span>Chord</span><strong id="detected">-</strong>
          <span>Lock</span><strong id="confidence">0%</strong>
          <span>Input</span><strong id="volume">0%</strong>
        </div>
        <div class="blade-panel">
          <div class="panel-header compact">
            <span>Chord Keys</span>
            <strong>Manual</strong>
          </div>
          <div class="chord-pad" aria-label="manual chord controls">
            ${chordButtons}
          </div>
        </div>
        <details class="advanced-tools">
          <summary>
            <span>Practice tools<small>Mic calibration and guitar shape</small></span>
          </summary>
          <div class="advanced-tools-content">
            <div class="calibration-panel">
              <div class="panel-header compact">
                <span>Mic Tuning</span>
                <strong>Hold chord</strong>
              </div>
              <div class="calibration-pad" aria-label="microphone calibration controls">
                ${calibrationButtons}
              </div>
            </div>
            <div class="chord-chart-panel">
              <div class="panel-header compact">
                <span>Guitar Shape</span>
                <strong id="chartChord">C</strong>
              </div>
              <div id="chordChart" class="chord-chart"></div>
            </div>
          </div>
        </details>
      </aside>
    </main>

    <dialog
      id="onboarding"
      class="onboarding"
      aria-labelledby="onboardingTitle"
      aria-describedby="onboardingDescription"
    >
      <div class="onboarding-panel">
        <div class="onboarding-heading">
          <span>Set your input</span>
          <h2 id="onboardingTitle">Choose how you play.</h2>
          <p id="onboardingDescription">
            Start instantly with the chord keys, connect a MIDI controller, or let the microphone listen to your guitar.
          </p>
        </div>
        <div class="input-choice-list" role="group" aria-label="preferred input">
          <button id="onboardingManual" class="input-choice" type="button" aria-pressed="true">
            <span class="choice-mark" aria-hidden="true">1</span>
            <span><strong>Manual controls</strong><small>Play now with the on-screen chord keys.</small></span>
            <span class="choice-state">Selected</span>
          </button>
          <button id="onboardingMic" class="input-choice" type="button" aria-pressed="false">
            <span class="choice-mark" aria-hidden="true">2</span>
            <span><strong>Microphone</strong><small>Listen for live guitar chords after permission is granted.</small></span>
            <span class="choice-state">Choose</span>
          </button>
          <button id="onboardingMidi" class="input-choice" type="button" aria-pressed="false">
            <span class="choice-mark" aria-hidden="true">3</span>
            <span><strong>MIDI controller</strong><small>Use note input from a connected keyboard or guitar interface.</small></span>
            <span class="choice-state">Choose</span>
          </button>
        </div>
        <button id="startGameButton" type="button">Start manual run</button>
      </div>
    </dialog>
  `
}
