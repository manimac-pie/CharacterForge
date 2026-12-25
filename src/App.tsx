import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type GameData, loadGameData } from './data/loader';
import { makeView } from './data/view';
import { ABILITIES } from './data/util';
import { ImportError, importJsonText } from './io/json';
import { type Character, newCharacter, withAbilityMethod } from './model/character';
import { type Edition, type Settings, defaultSettings, switchEdition } from './model/settings';
import { type WizardStep, firstStep } from './model/steps';
import { derive } from './rules/derive';
import { Ctx, type UiPrefs } from './ui/context';
import { Home } from './ui/Home';
import { Icon } from './ui/Icon';
import { Portrait } from './ui/Portrait';
import { SettingsPage } from './ui/SettingsPage';
import { TermPopover } from './ui/TermPopover';
import { Wizard, stepsFor } from './ui/Wizard';

type Screen = 'home' | 'settings' | 'wizard';
/** The homebrew being edited in Settings. */
export type BrewDraft = Pick<Settings, 'homebrew' | 'homebrewFiles'>;

export default function App() {
  const [ui, setUi] = useState<UiPrefs>(() => ({
    dark: false,
    showArt: true,
    pinned: false,
  }));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [data, setData] = useState<GameData | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string>('');
  const [progress, setProgress] = useState({ done: 0, total: 1 });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [char, setCharState] = useState<Character | null>(null);
  const [draftSettings, setDraftSettings] = useState<Settings>(() => defaultSettings('2024'));
  const [screen, setScreen] = useState<Screen>('home');
  const [step, setStep] = useState<WizardStep>(() => firstStep(draftSettings.edition));
  const [banner, setBanner] = useState<{ kind: 'ok' | 'warn'; text: string; notes?: string[] } | null>(null);
  const [settingsFrom, setSettingsFrom] = useState<'new' | 'edit'>('new');
  const fileInput = useRef<HTMLInputElement>(null);

  const dataUrl = char?.settings.dataUrl ?? draftSettings.dataUrl;
  // While Settings is open, load the homebrew being edited there so its books can be picked immediately.
  const [brewDraft, setBrewDraft] = useState<BrewDraft | null>(null);
  const brewFrom: BrewDraft = (screen === 'settings' && brewDraft) || char?.settings || draftSettings;
  const activeBrew = brewFrom.homebrew ?? [];
  // Uploaded files' entries carry a hash of their contents, so the key changes when a file does.
  const dataKey = `${dataUrl}\n${activeBrew.join('\n')}`;
  const [dataLoading, setDataLoading] = useState(false);

  useEffect(() => {
    if (dataKey === loadedUrl) return;
    let cancelled = false;
    setLoadError(null);
    setDataLoading(true);
    // Keep showing the current data while homebrew loads; official files are cached.
    loadGameData(dataUrl, (done, total) => !cancelled && setProgress({ done, total }), activeBrew, brewFrom.homebrewFiles)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setLoadedUrl(dataKey);
        setDataLoading(false);
        // Settings shows this on its Homebrew card.
        if (d.brewErrors?.length && screen !== 'settings') setBanner({ kind: 'warn', text: "Some homebrew couldn't be loaded:", notes: d.brewErrors });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setDataLoading(false);
        setLoadError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, loadedUrl]);
  const onBrewChange = useCallback((brew: BrewDraft) => setBrewDraft(brew), []);

  const settings = char?.settings ?? draftSettings;
  const view = useMemo(() => (data ? makeView(data, settings) : null), [data, settings]);
  const sheet = useMemo(() => (view && char ? derive(char, view) : null), [view, char]);

  const setChar = useCallback((fn: (c: Character) => Character) => setCharState((c) => (c ? fn(c) : c)), []);
  const setChoice = useCallback(
    (id: string, values: string[]) =>
      setCharState((c) => {
        if (!c) return c;
        const choices = { ...c.choices };
        if (values.length) choices[id] = values;
        else delete choices[id];
        return { ...c, choices };
      }),
    [],
  );

  const goStep = useCallback((s: WizardStep) => {
    setStep(s);
    setScreen('wizard');
    window.scrollTo(0, 0);
  }, []);

  // Home: Start goes straight into the builder with the home page's settings; Customize opens Settings first.
  const startNew = () => {
    setCharState(newCharacter(draftSettings));
    setStep(firstStep(draftSettings.edition));
    setScreen('wizard');
    window.scrollTo(0, 0);
  };
  const customizeNew = () => {
    setSettingsFrom('new');
    setScreen('settings');
    window.scrollTo(0, 0);
  };
  const pickEdition = (ed: Edition) => setDraftSettings((d) => switchEdition(d, ed));

  const saveSettings = (s: Settings) => {
    if (settingsFrom === 'new' || !char) {
      setCharState(newCharacter(s));
      setStep(firstStep(s.edition));
      setScreen('wizard');
    } else {
      setCharState({ ...char, settings: s, abilities: withAbilityMethod(char.abilities, s.abilityMethod) });
      setScreen('wizard');
    }
    window.scrollTo(0, 0);
  };

  const openSettings = () => {
    if (char) {
      setSettingsFrom('edit');
      setDraftSettings(char.settings);
    } else setSettingsFrom('new');
    setScreen('settings');
    window.scrollTo(0, 0);
  };

  const handleFile = async (file: File) => {
    try {
      if (!view || !data) throw new ImportError('The game data is still loading. Try again in a moment.');
      let next: Character;
      let notes: string[] = [];
      if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
        const { importPdf } = await import('./io/pdf');
        const res = await importPdf(await file.arrayBuffer(), view);
        next = res.char;
        notes = res.notes;
        if (res.fromFields) {
          // The sheet shows totals; turn them back into base scores using the bonuses the app knows about.
          const s = derive(next, makeView(data, next.settings));
          for (const ab of ABILITIES) next.abilities.base[ab] = Math.max(1, next.abilities.base[ab] - (s.abilities[ab].score - s.abilities[ab].base));
        }
      } else {
        next = importJsonText(await file.text());
      }
      setCharState(next);
      setBanner({ kind: notes.length ? 'warn' : 'ok', text: `Loaded ${next.details.name || 'your character'} from ${file.name}.`, notes });
      setStep('review');
      setScreen('wizard');
      window.scrollTo(0, 0);
    } catch (e) {
      setBanner({ kind: 'warn', text: e instanceof Error ? e.message : String(e) });
    }
  };

  const steps = stepsFor(settings.edition);
  const mode = ui.dark ? 'dark' : 'light';
  const editionLabel = `${settings.edition} rules · ${settings.sources.length} book${settings.sources.length === 1 ? '' : 's'}`;

  return (
    <div className={`app ${mode}`}>
      <header className="topbar">
        <button className="brand" onClick={() => setScreen('home')}>
          <span className="logo">
            <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" />
          </span>
          Character Forge
        </button>
        {(char || screen === 'settings') && <span className="ed">{editionLabel}</span>}
        {screen === 'wizard' && char && (
          <span className="crumb">
            Step {steps.findIndex((x) => x.id === step) + 1} of {steps.length} · <b>{steps.find((x) => x.id === step)?.label}</b>
          </span>
        )}
        <div className="spacer" />
        <div className="mode-toggle" role="group" aria-label="Color mode">
          <button className={!ui.dark ? 'on' : ''} onClick={() => setUi({ ...ui, dark: false })} aria-label="Light mode" title="Light mode">
            <Icon name="sun" />
          </button>
          <button className={ui.dark ? 'on' : ''} onClick={() => setUi({ ...ui, dark: true })} aria-label="Dark mode" title="Dark mode">
            <Icon name="moon" />
          </button>
        </div>
        <button className="tb-btn" onClick={() => fileInput.current?.click()} aria-label="Upload a character">
          <Icon name="scroll-unfurled" />
          <span className="lbl-long">Upload</span>
        </button>
        <button className="tb-btn" onClick={openSettings} aria-label="Settings">
          <Icon name="cog" />
          <span className="lbl-long">Settings</span>
        </button>
        {screen === 'wizard' && char && sheet && (
          <button className="tb-btn char" onClick={() => setDrawerOpen((o) => !o)} aria-expanded={drawerOpen} title="Character summary">
            <Portrait char={char} view={view!} sheet={sheet} showArt={ui.showArt} />
            <span className="nm">{char.details.name || 'Your character'}</span>
            <span className="mini">
              {char.levels.length ? `AC ${sheet.ac} · HP ${sheet.hpMax}` : 'no class yet'}
              {sheet.warnings.length ? <em> · {sheet.warnings.length} to do</em> : ' · ✓'}
            </span>
          </button>
        )}
        <input
          ref={fileInput}
          type="file"
          accept=".json,.pdf,application/json,application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
      </header>
      {banner && (
        <div className={`banner ${banner.kind}`}>
          <div>
            {banner.text}
            {banner.notes?.map((n, i) => (
              <div key={i} className="small">
                • {n}
              </div>
            ))}
          </div>
          <div className="spacer" />
          <button className="btn xs secondary" onClick={() => setBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {loadError ? (
        <div className="panel loading">
          <h2>Couldn't load the game data</h2>
          <p className="muted">{loadError}</p>
          <p className="small muted">Data source: {dataUrl}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn" onClick={() => setLoadedUrl('')}>
              Try again
            </button>
            <button className="btn secondary" onClick={openSettings}>
              Settings
            </button>
          </div>
        </div>
      ) : screen === 'settings' && data ? (
        <SettingsPage
          data={data}
          initial={draftSettings}
          ui={ui}
          isNew={settingsFrom === 'new' || !char}
          onCancel={(s) => {
            setBrewDraft(null);
            if (settingsFrom === 'new' || !char) {
              // Keep a new character's choices so the home page shows them.
              setDraftSettings(s);
              setScreen('home');
            } else setScreen('wizard');
          }}
          onSave={(s) => {
            setBrewDraft(null);
            saveSettings(s);
          }}
          onBrewChange={onBrewChange}
          loadingBrew={dataLoading}
          onBrewReload={() => setLoadedUrl('')}
        />
      ) : screen === 'home' || !data ? (
        <Home
          ui={ui}
          view={view}
          loading={!data}
          progress={progress}
          draft={draftSettings}
          onEdition={pickEdition}
          hasCharacter={!!char}
          characterName={char?.details.name}
          onStart={startNew}
          onCustomize={customizeNew}
          onContinue={() => setScreen('wizard')}
          onFile={handleFile}
        />
      ) : view && char && sheet ? (
        <Ctx.Provider value={{ view, char, sheet, setChar, setChoice, ui, goStep }}>
          <Wizard
            step={step}
            setStep={goStep}
            drawerOpen={drawerOpen}
            setDrawerOpen={setDrawerOpen}
            pinned={ui.pinned}
            setPinned={(p) => setUi({ ...ui, pinned: p })}
            openSettings={openSettings}
          />
          <TermPopover />
        </Ctx.Provider>
      ) : (
        <Home
          ui={ui}
          view={view}
          loading={false}
          progress={progress}
          draft={draftSettings}
          onEdition={pickEdition}
          hasCharacter={false}
          onStart={startNew}
          onCustomize={customizeNew}
          onContinue={() => {}}
          onFile={handleFile}
        />
      )}
    </div>
  );
}
