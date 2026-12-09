import { useState, useMemo } from 'react';
import { Layers, FileText, Music2, Eye, Sliders, Check, Lock } from 'lucide-react';
import { parseStudioSections } from '../../../utils/studioParser';
import { hasPermission, isOwnerUser, PERMISSIONS } from '../../../utils/permissions';
import StudioStepDatos from './StudioStepDatos';
import StudioStepEstructura from './StudioStepEstructura';
import StudioStepLetra from './StudioStepLetra';
import StudioStepAcordes from './StudioStepAcordes';
import StudioStepVistaPrevia from './StudioStepVistaPrevia';

const STEPS = [
  { id: 1, name: 'Datos', icon: Sliders, description: 'Metadatos, tono y tempo' },
  { id: 2, name: 'Estructura', icon: Layers, description: 'Mapa y bloques de secciones' },
  { id: 3, name: 'Letra', icon: FileText, description: 'Letra y diapositivas 16:9' },
  { id: 4, name: 'Acordes', icon: Music2, description: 'Colocación visual de acordes' },
  { id: 5, name: 'Vista Previa', icon: Eye, description: 'Proyección y retorno en vivo' },
];

const KadoshStudio = ({
  titulo,
  setTitulo,
  artista,
  setArtista,
  tono,
  setTono,
  bpm,
  setBpm,
  etiquetas,
  setEtiquetas,
  tonosCantantes,
  onOpenSingerModal,
  tonosDisponibles,
  etiquetasDisponibles,
  detectedKey,
  letraRaw,
  setLetraRaw,
  fondoUrl,
  projectionStyle,
  handleSave,
  isSaving,
  isDirty,
  user,
  initialStep = 1,
}) => {
  const [currentStep, setCurrentStep] = useState(initialStep || 1);
  const [selectedSectionIndex, setSelectedSectionIndex] = useState(0);
  const [metrica, setMetrica] = useState('4/4');
  const [capo, setCapo] = useState('0');

  // Evaluación de permisos granulares RBAC / ABAC
  const isOwner = isOwnerUser(user);
  const canEditMetadata = isOwner || hasPermission(user, PERMISSIONS.SONGS_EDIT_METADATA);
  const canEditStructure = isOwner || hasPermission(user, PERMISSIONS.SONGS_EDIT_STRUCTURE);
  const canEditLyrics = isOwner || hasPermission(user, PERMISSIONS.SONGS_EDIT_LYRICS);
  const canEditChords = isOwner || hasPermission(user, PERMISSIONS.SONGS_EDIT_CHORDS);
  const canEditAny = canEditMetadata || canEditStructure || canEditLyrics || canEditChords;

  const stepPermissions = {
    1: canEditMetadata,
    2: canEditStructure,
    3: canEditLyrics,
    4: canEditChords,
    5: canEditAny,
  };

  // Parse sections for Studio navigation and real-time reflection
  const sections = useMemo(() => {
    return parseStudioSections(letraRaw);
  }, [letraRaw]);

  const handleNextStep = () => {
    setCurrentStep((prev) => Math.min(5, prev + 1));
  };

  const handlePrevStep = () => {
    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Barra de Pasos Estilo WorshipFlow / KADOSH Studio (Scroll horizontal táctil en móviles) */}
      <div className="p-1.5 sm:p-3 rounded-2xl sm:rounded-3xl bg-zinc-950/80 border border-white/10 backdrop-blur-md shadow-xl overflow-x-auto scrollbar-none">
        <div className="flex sm:grid sm:grid-cols-5 gap-1.5 sm:gap-2 min-w-max sm:min-w-0">
          {STEPS.map((step) => {
            const Icon = step.icon;
            const isActive = currentStep === step.id;
            const isCompleted = currentStep > step.id;
            const isAllowed = stepPermissions[step.id] ?? true;

            return (
              <button
                key={step.id}
                type="button"
                onClick={() => setCurrentStep(step.id)}
                className={`flex flex-row items-center justify-start gap-2 px-3 sm:px-4 py-2 sm:py-3 rounded-xl sm:rounded-2xl transition-all duration-200 text-left shrink-0 sm:shrink ${
                  isActive
                    ? 'bg-amber-500 text-zinc-950 font-black shadow-lg shadow-amber-500/25 scale-[1.02]'
                    : isCompleted
                    ? 'bg-zinc-900/60 text-amber-300/90 hover:bg-zinc-800/80 border border-amber-500/20'
                    : 'bg-transparent text-zinc-400 hover:text-white hover:bg-zinc-900/40'
                }`}
              >
                <div
                  className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg sm:rounded-xl flex items-center justify-center text-xs font-black transition-colors shrink-0 ${
                    isActive
                      ? 'bg-zinc-950 text-amber-400'
                      : isCompleted
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {isCompleted ? <Check size={14} className="stroke-[3]" /> : step.id}
                </div>

                <div className="truncate text-left">
                  <span className="flex items-center gap-1.5 text-xs font-black tracking-tight truncate">
                    <Icon size={12} className="opacity-80" />
                    <span>{step.name}</span>
                    {!isAllowed && (
                      <Lock
                        size={11}
                        className={isActive ? 'text-zinc-950/90 ml-0.5 shrink-0' : 'text-amber-400/90 ml-0.5 shrink-0'}
                        title="Paso en modo solo lectura"
                      />
                    )}
                  </span>
                  <span className={`hidden md:block text-[9px] font-medium leading-none truncate ${isActive ? 'text-zinc-900/80 font-bold' : 'text-zinc-500'}`}>
                    {step.description}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Renderizado del Paso Activo */}
      <div className="min-h-[480px]">
        {currentStep === 1 && (
          <StudioStepDatos
            titulo={titulo}
            setTitulo={setTitulo}
            artista={artista}
            setArtista={setArtista}
            tono={tono}
            setTono={setTono}
            bpm={bpm}
            setBpm={setBpm}
            metrica={metrica}
            setMetrica={setMetrica}
            capo={capo}
            setCapo={setCapo}
            etiquetas={etiquetas}
            setEtiquetas={setEtiquetas}
            tonosCantantes={tonosCantantes}
            onOpenSingerModal={onOpenSingerModal}
            tonosDisponibles={tonosDisponibles}
            etiquetasDisponibles={etiquetasDisponibles}
            detectedKey={detectedKey}
            onNext={handleNextStep}
            canEditMetadata={canEditMetadata}
          />
        )}

        {currentStep === 2 && (
          <StudioStepEstructura
            letraRaw={letraRaw}
            setLetraRaw={setLetraRaw}
            sections={sections}
            onNavigateToStep={setCurrentStep}
            onSelectSection={setSelectedSectionIndex}
            onPrev={handlePrevStep}
            onNext={handleNextStep}
            canEditStructure={canEditStructure}
            canEditLyrics={canEditLyrics}
            canEditChords={canEditChords}
          />
        )}

        {currentStep === 3 && (
          <StudioStepLetra
            letraRaw={letraRaw}
            setLetraRaw={setLetraRaw}
            sections={sections}
            selectedSectionIndex={selectedSectionIndex}
            onSelectSection={setSelectedSectionIndex}
            onPrev={handlePrevStep}
            onNext={handleNextStep}
            fondoUrl={fondoUrl}
            projectionStyle={projectionStyle}
            canEditLyrics={canEditLyrics}
            canEditStructure={canEditStructure}
          />
        )}

        {currentStep === 4 && (
          <StudioStepAcordes
            letraRaw={letraRaw}
            setLetraRaw={setLetraRaw}
            tono={tono}
            setTono={setTono}
            sections={sections}
            selectedSectionIndex={selectedSectionIndex}
            onSelectSection={setSelectedSectionIndex}
            onPrev={handlePrevStep}
            onNext={handleNextStep}
            canEditChords={canEditChords}
            canEditStructure={canEditStructure}
          />
        )}

        {currentStep === 5 && (
          <StudioStepVistaPrevia
            titulo={titulo}
            artista={artista}
            tono={tono}
            bpm={bpm}
            sections={sections}
            fondoUrl={fondoUrl}
            projectionStyle={projectionStyle}
            onPrev={handlePrevStep}
            onSave={() => handleSave({ navigateOnSuccess: false })}
            isSaving={isSaving}
            isDirty={isDirty}
            canEditAny={canEditAny}
          />
        )}
      </div>
    </div>
  );
};

export default KadoshStudio;
