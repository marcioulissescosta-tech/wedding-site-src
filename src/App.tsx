import { HEALTH_PATH } from '../shared/health'

export function App() {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-10 sm:py-20">
      <header className="max-w-2xl">
        <p className="mb-3 font-semibold text-stone-700">Site em desenvolvimento</p>
        <h1 className="font-serif text-4xl leading-tight text-stone-950 sm:text-6xl">
          Luzia e Marcio
        </h1>
        <p className="mt-4 text-lg">Site do casamento</p>
      </header>

      <section
        aria-labelledby="evento"
        className="mt-8 rounded-2xl border border-stone-300 bg-white p-5 sm:mt-12 sm:p-8"
      >
        <h2 id="evento" className="text-2xl font-semibold text-stone-950">
          Informações do evento
        </h2>
        <dl className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <dt className="font-semibold">Data e horário</dt>
            <dd className="mt-1 text-stone-700">A definir</dd>
          </div>
          <div>
            <dt className="font-semibold">Local</dt>
            <dd className="mt-1 text-stone-700">A definir</dd>
          </div>
        </dl>
      </section>

      {/* Keep the native link in WebKit's default keyboard tab order. */}
      <a
        className="mt-5 inline-flex min-h-11 items-center rounded-sm py-2 font-semibold text-emerald-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-900"
        href={HEALTH_PATH}
        tabIndex={0}
      >
        Consultar status da API
      </a>
    </main>
  )
}
