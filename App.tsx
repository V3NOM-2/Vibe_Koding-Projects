import React, { useState, useEffect, useRef } from 'react';
import { GENRE_OPTIONS, Genre, AppState, ComicPanel, CharacterConfig, COLOR_PALETTE, ACCESSORIES, Accessory } from './types';
import { fileToBase64 } from './utils';
import { generateComicScript, generatePanelImage } from './services/geminiService';
import { Button } from './components/Button';

const App: React.FC = () => {
  const [state, setState] = useState<AppState>({
    mainChar: {
      image: null,
      preview: null,
      primaryColor: 'Blue',
      accentColor: 'Red',
      accessory: 'none'
    },
    coChar: {
      image: null,
      preview: null,
      primaryColor: 'Green',
      accentColor: 'Yellow',
      accessory: 'none'
    },
    genre: Genre.SUPERHERO,
    customGenre: '',
    plot: '',
    generatedScript: [],
    generatedPanels: [],
    status: 'idle',
    progress: 0,
    errorMessage: null,
    currentPanelIndex: 0
  });

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === 'completed' && scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [state.status]);

  const updateMainChar = (updates: Partial<CharacterConfig>) => {
    setState(prev => ({ ...prev, mainChar: { ...prev.mainChar, ...updates } }));
  };

  const updateCoChar = (updates: Partial<CharacterConfig>) => {
    setState(prev => ({ ...prev, coChar: { ...prev.coChar, ...updates } }));
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, isMain: boolean) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      try {
        const base64 = await fileToBase64(file);
        if (isMain) {
          updateMainChar({ image: file, preview: base64 });
        } else {
          updateCoChar({ image: file, preview: base64 });
        }
      } catch (err) {
        console.error("Error reading file", err);
      }
    }
  };

  const generateComic = async () => {
    if (!state.mainChar.image || !state.plot) {
      setState(prev => ({ ...prev, errorMessage: "Main character image and plot are required!" }));
      return;
    }

    if (state.plot.split('.').length < 4) {
      setState(prev => ({ ...prev, errorMessage: "Please provide a richer plot summary (at least 4 sentences)." }));
      return;
    }

    setState(prev => ({ ...prev, status: 'scripting', errorMessage: null, progress: 10, currentPanelIndex: 0 }));

    try {
      const selectedGenre = state.genre === Genre.CUSTOM ? state.customGenre : state.genre;
      const hasCoChar = !!state.coChar.image || state.coChar.primaryColor !== ''; // Always true basically as we allow customization even without image
      
      // 1. Generate Script
      const script = await generateComicScript(
        selectedGenre, 
        state.plot, 
        hasCoChar
      );

      setState(prev => ({ 
        ...prev, 
        generatedScript: script, 
        status: 'generating_images',
        progress: 20
      }));

      // 2. Generate Images Sequentially
      const panels: ComicPanel[] = [];
      
      for (let i = 0; i < script.length; i++) {
        const panelScript = script[i];
        
        try {
          const imageRaw = await generatePanelImage(panelScript, selectedGenre, state.mainChar, state.coChar);
          const imageUrl = `data:image/jpeg;base64,${imageRaw}`;
          
          panels.push({
            ...panelScript,
            imageBase64: imageUrl
          });

          setState(prev => ({
            ...prev,
            generatedPanels: [...panels],
            progress: 20 + Math.floor(((i + 1) / script.length) * 80)
          }));

        } catch (error) {
          console.error(`Failed to generate panel ${i + 1}`, error);
          panels.push({
            ...panelScript,
            imageBase64: undefined 
          });
        }
      }

      setState(prev => ({ 
        ...prev, 
        generatedPanels: panels, 
        status: 'completed',
        progress: 100 
      }));

    } catch (error: any) {
      setState(prev => ({ 
        ...prev, 
        status: 'error', 
        errorMessage: error.message || "Something went wrong during generation."
      }));
    }
  };

  const reset = () => {
    setState(prev => ({
      ...prev,
      status: 'idle',
      generatedScript: [],
      generatedPanels: [],
      progress: 0,
      errorMessage: null,
      currentPanelIndex: 0
    }));
  };

  const nextPanel = () => {
    setState(prev => ({
      ...prev,
      currentPanelIndex: Math.min(prev.generatedPanels.length - 1, prev.currentPanelIndex + 1)
    }));
  };

  const prevPanel = () => {
    setState(prev => ({
      ...prev,
      currentPanelIndex: Math.max(0, prev.currentPanelIndex - 1)
    }));
  };

  // Render Customization UI Helper
  const renderCustomization = (config: CharacterConfig, updateFunc: (u: Partial<CharacterConfig>) => void, title: string, isMain: boolean) => (
    <div className="space-y-4">
      <label className="block text-sm font-semibold text-amber-400 uppercase tracking-wide">{title}</label>
      
      {/* Image Upload */}
      <div className="relative group mb-4">
        <input 
          type="file" 
          accept="image/*"
          onChange={(e) => handleImageUpload(e, isMain)}
          className="hidden" 
          id={`char-upload-${isMain ? 'main' : 'co'}`}
        />
        <label 
          htmlFor={`char-upload-${isMain ? 'main' : 'co'}`} 
          className={`block w-full aspect-[4/3] rounded-lg border-2 border-dashed flex items-center justify-center cursor-pointer transition-all overflow-hidden relative ${config.preview ? 'border-amber-500 bg-black' : 'border-gray-600 hover:border-gray-400 bg-[#252525]'}`}
        >
          {config.preview ? (
            <img src={config.preview} alt={title} className="w-full h-full object-cover" />
          ) : (
            <div className="text-center p-4">
              <span className="text-3xl block mb-2">{isMain ? '🦸‍♂️' : '🦹‍♀️'}</span>
              <span className="text-gray-400 text-xs">{isMain ? 'Required Face' : 'Optional Face'}</span>
            </div>
          )}
          {!config.preview && !isMain && (
             <span className="absolute bottom-2 text-[10px] text-gray-500">AI Generated if empty</span>
          )}
        </label>
      </div>

      {/* Colors */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="text-xs text-gray-400 uppercase">Outfit Color</label>
          <select 
            value={config.primaryColor}
            onChange={(e) => updateFunc({ primaryColor: e.target.value })}
            className="w-full bg-[#252525] border border-gray-700 text-white rounded text-sm p-2 mt-1"
          >
            {COLOR_PALETTE.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-gray-400 uppercase">Accent Color</label>
          <select 
             value={config.accentColor}
             onChange={(e) => updateFunc({ accentColor: e.target.value })}
             className="w-full bg-[#252525] border border-gray-700 text-white rounded text-sm p-2 mt-1"
          >
            {COLOR_PALETTE.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </div>
      </div>

      {/* Accessory */}
      <div>
        <label className="text-xs text-gray-400 uppercase">Accessory</label>
        <select 
            value={config.accessory}
            onChange={(e) => updateFunc({ accessory: e.target.value as Accessory })}
            className="w-full bg-[#252525] border border-gray-700 text-white rounded text-sm p-2 mt-1"
        >
          {ACCESSORIES.map(a => <option key={a} value={a}>{a.charAt(0).toUpperCase() + a.slice(1)}</option>)}
        </select>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#121212] text-white selection:bg-amber-500 selection:text-black font-sans">
      {/* Header */}
      <header className="border-b border-gray-800 bg-[#1a1a1a] p-4 sticky top-0 z-50 shadow-lg">
        <div className="max-w-6xl mx-auto flex justify-between items-center">
          <h1 className="text-3xl text-amber-500 font-comic-header uppercase tracking-wider drop-shadow-[2px_2px_0_rgba(0,0,0,1)] text-stroke">
            GenComic AI
          </h1>
          {state.status === 'completed' && (
            <Button onClick={reset} variant="secondary" className="text-xs py-2 px-4">
              New Comic
            </Button>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-12">
        
        {/* INPUT SECTION */}
        {state.status === 'idle' && (
          <div className="space-y-8 animate-fade-in">
            
            {/* 1. Character Setup */}
            <section className="bg-[#1e1e1e] p-6 rounded-xl border border-gray-800 shadow-2xl">
              <h2 className="text-2xl font-bold mb-6 font-comic-header text-gray-200 border-b border-gray-700 pb-2">1. Cast Your Characters</h2>
              <div className="grid md:grid-cols-2 gap-12">
                {renderCustomization(state.mainChar, updateMainChar, "Main Character", true)}
                {renderCustomization(state.coChar, updateCoChar, "Co-Character", false)}
              </div>
            </section>

            {/* 2. Story Settings */}
            <section className="bg-[#1e1e1e] p-6 rounded-xl border border-gray-800 shadow-2xl">
              <h2 className="text-2xl font-bold mb-6 font-comic-header text-gray-200 border-b border-gray-700 pb-2">2. Plot & Genre</h2>
              
              <div className="grid gap-6">
                <div>
                  <label className="block text-sm font-semibold text-gray-400 uppercase tracking-wide mb-2">Genre</label>
                  <select 
                    value={state.genre}
                    onChange={(e) => setState(prev => ({ ...prev, genre: e.target.value as Genre }))}
                    className="w-full bg-[#252525] border border-gray-700 text-white rounded-lg p-3 focus:ring-2 focus:ring-amber-500 outline-none"
                  >
                    {GENRE_OPTIONS.map(g => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>

                {state.genre === Genre.CUSTOM && (
                  <div>
                     <label className="block text-sm font-semibold text-gray-400 uppercase tracking-wide mb-2">Custom Genre</label>
                     <input 
                      type="text"
                      value={state.customGenre}
                      onChange={(e) => setState(prev => ({ ...prev, customGenre: e.target.value }))}
                      placeholder="e.g. Noir Detective with Steampunk elements"
                      className="w-full bg-[#252525] border border-gray-700 text-white rounded-lg p-3 focus:ring-2 focus:ring-amber-500 outline-none"
                     />
                  </div>
                )}

                <div>
                  <label className="block text-sm font-semibold text-gray-400 uppercase tracking-wide mb-2">Plot Summary (Rich Details Required)</label>
                  <textarea 
                    value={state.plot}
                    onChange={(e) => setState(prev => ({ ...prev, plot: e.target.value }))}
                    placeholder="Enter 4-7 sentences. Include substantial dialogue points. E.g., 'Captain Solar confronts Dr. Void in his lair. 'You cannot stop the eclipse!' shouts Void. Solar retorts, 'Light always pierces the darkness!' as he charges his photon beam...'"
                    rows={6}
                    className="w-full bg-[#252525] border border-gray-700 text-white rounded-lg p-3 focus:ring-2 focus:ring-amber-500 outline-none resize-none"
                  />
                  <p className="text-xs text-gray-500 mt-2 text-right">More details = Better script</p>
                </div>
              </div>
            </section>

            {state.errorMessage && (
              <div className="bg-red-900/50 border border-red-500 text-red-200 p-4 rounded-lg flex items-center gap-2">
                <span>⚠️</span> {state.errorMessage}
              </div>
            )}

            <Button onClick={generateComic} className="w-full text-xl py-6 uppercase tracking-widest font-comic-header shadow-orange-500/20 shadow-lg hover:shadow-orange-500/40 transform hover:-translate-y-1">
              Generate Comic Strip
            </Button>
          </div>
        )}

        {/* LOADING / PROGRESS */}
        {(state.status === 'scripting' || state.status === 'generating_images') && (
          <div className="text-center py-32 space-y-8 animate-pulse">
            <div className="relative max-w-xl mx-auto h-8 bg-gray-800 rounded-full overflow-hidden border-2 border-gray-700">
              <div 
                className="absolute top-0 left-0 h-full bg-gradient-to-r from-amber-500 to-orange-600 transition-all duration-500 ease-out"
                style={{ width: `${state.progress}%` }}
              />
            </div>
            <h2 className="text-4xl font-comic-header text-amber-500">
              {state.status === 'scripting' ? "Writing the Script..." : `Inking Panel ${state.generatedPanels.length + 1} of 10...`}
            </h2>
            <p className="text-gray-400 font-comic-text text-xl">
              {state.status === 'scripting' 
                ? "Constructing plot arc and dialogue..." 
                : "Applying consistency models and rendering visuals..."}
            </p>
          </div>
        )}

        {/* ERROR STATE */}
        {state.status === 'error' && (
          <div className="text-center py-20 bg-[#1e1e1e] rounded-xl border border-red-900">
            <h2 className="text-3xl text-red-500 font-comic-header mb-4">GENERATION FAILED</h2>
            <p className="text-gray-300 mb-8">{state.errorMessage}</p>
            <Button onClick={reset} variant="secondary">Return to Editor</Button>
          </div>
        )}

        {/* READER VIEW (CAROUSEL) */}
        {state.status === 'completed' && state.generatedPanels.length > 0 && (
          <div ref={scrollRef} className="flex flex-col items-center justify-center min-h-[80vh]">
            
            <div className="w-full max-w-5xl aspect-video md:aspect-[16/10] relative bg-black rounded-lg shadow-2xl border-4 border-[#222] overflow-hidden group">
              
              {/* Main Image */}
              {state.generatedPanels[state.currentPanelIndex].imageBase64 ? (
                <img 
                  src={state.generatedPanels[state.currentPanelIndex].imageBase64} 
                  className="w-full h-full object-contain bg-[#0a0a0a]"
                  alt={`Panel ${state.currentPanelIndex + 1}`}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-600">Image Generation Failed</div>
              )}

              {/* Dialogue Overlay - Cinematic/Visual Novel Style */}
              {state.generatedPanels[state.currentPanelIndex].dialogue && (
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black via-black/90 to-transparent pt-12 pb-8 px-8 md:px-16 min-h-[20%] flex flex-col justify-end">
                   <div className="max-w-4xl mx-auto w-full">
                     <p className="text-amber-400 font-comic-header text-sm md:text-base uppercase tracking-wider mb-2 opacity-80">
                       Panel {state.currentPanelIndex + 1}
                     </p>
                     <p className="text-white font-comic-text text-lg md:text-2xl leading-relaxed drop-shadow-md">
                       "{state.generatedPanels[state.currentPanelIndex].dialogue}"
                     </p>
                   </div>
                </div>
              )}

              {/* Navigation Arrows */}
              <button 
                onClick={prevPanel}
                disabled={state.currentPanelIndex === 0}
                className="absolute left-4 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-amber-500/80 text-white p-4 rounded-full transition-all disabled:opacity-0 disabled:cursor-default backdrop-blur-sm"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-8 h-8">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
                </svg>
              </button>
              
              <button 
                onClick={nextPanel}
                disabled={state.currentPanelIndex === state.generatedPanels.length - 1}
                className="absolute right-4 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-amber-500/80 text-white p-4 rounded-full transition-all disabled:opacity-0 disabled:cursor-default backdrop-blur-sm"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-8 h-8">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
              </button>

              {/* Page Indicator */}
              <div className="absolute top-4 right-4 bg-black/60 px-3 py-1 rounded-full text-white text-sm font-bold border border-white/10 backdrop-blur">
                {state.currentPanelIndex + 1} / {state.generatedPanels.length}
              </div>
            </div>

            {/* Visual Description (Optional context below the "book") */}
            <div className="mt-6 max-w-3xl text-center text-gray-500 text-sm italic">
               Visual Description: {state.generatedPanels[state.currentPanelIndex].visualDescription}
            </div>

            <div className="mt-8 flex gap-4">
              <Button onClick={reset} variant="secondary">Create New Comic</Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;