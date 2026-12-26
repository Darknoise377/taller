const STEPS = ['Pendiente', 'Pagado', 'Enviado'];
const LINE = ['w-0', 'w-1/2', 'w-full'];

/** How far an order has gone: 1 without its payment yet, 2 paid, 3 sent. */
export default function OrderSteps({ reached }: { reached: number }) {
  return (
    <div className="relative">
      {/* From the centre of the first circle to the centre of the last */}
      <div className="absolute inset-x-1/6 top-4 h-0.5 -translate-y-1/2 bg-slate-200 dark:bg-slate-700">
        <div className={`h-full bg-[#0A2A66] transition-[width] duration-500 dark:bg-[#5B8DD9] ${LINE[reached - 1]}`} />
      </div>
      <ol className="relative flex">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i + 1 === reached ? 'step' : undefined} className="flex flex-1 flex-col items-center gap-1.5 text-sm font-semibold">
            <span aria-hidden="true" className={`flex size-8 items-center justify-center rounded-full ${i < reached ? 'bg-[#0A2A66] text-white dark:bg-[#2E5FA7]' : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}`}>{i + 1}</span>
            <span className={i < reached ? 'text-[#0A2A66] dark:text-white' : 'text-slate-600 dark:text-slate-400'}>{name}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
