import { SiteHeader } from "../../components/site-header";
import data from "../../data/challenge.json";

type Score = { grounded: number; correct: number; submitted: number; review: number; solved: number[]; seconds: number; usage: {prompt_tokens: number; completion_tokens: number} };
const labels: Record<string,string> = {
  closed: "Closed book", bm25: "32K · BM25", links: "128K · import tracing",
  matched128: "128K · matched", matched1M: "1M · matched", matched2M: "2M · matched",
  "1M": "1M · prefix", "2M": "2M · prefix", "4M": "4M · full corpus"
};
const number = (n: number) => n.toLocaleString("en-US");

export default function Challenge() {
  return <><SiteHeader/><main className="shell py-16">
    <p className="eyebrow text-signal">E402 / Blind experiment · Seed {data.seed}</p>
    <h1 className="font-serif text-6xl my-6">Would moving this import change the result?</h1>
    <p className="max-w-3xl text-lg">One file sets an environment variable. Another re-exports a function. A third reads the variable either during import or when called. Savant must trace all three lines and predict what happens if the import moves first.</p>
    <section className="my-10 border-y border-line py-6">
      <p className="eyebrow">{data.total} synthetic chains · {data.repos} pinned repositories · {data.model}</p>
      <h2 className="font-serif text-4xl mt-3">Evidence available vs. answers verified</h2>
      <p className="text-muted my-3">Bars show complete chains present in each prompt. Dashes mean no saved model response. Expand a row to inspect document positions.</p>
      {data.results.map(row => {
        const m = row.metrics as Score | null;
        return <details key={row.name} className="border-t border-line">
          <summary className="cursor-pointer py-4">
            <span className="inline-block w-52 font-medium">{labels[row.name]}</span>
            <span className="inline-block w-40 font-mono text-sm">~{number(row.tokens)} tokens</span>
            <span className="inline-block w-32 bg-[var(--paper-2)] h-2 mr-3"><span className="block h-full bg-sage" style={{width: row.available/data.total*100+"%"}}/></span>
            <span className="inline-block w-36">{row.available}/{data.total} present</span>
            <span className="text-signal">{m ? m.correct+"/"+data.total : "—"} correct</span>
          </summary>
          <div className="bg-card p-5 mb-4">
            <p>{number(row.files)} files · Approximate token offsets for assignment → re-export → read. Missing files marked ×.</p>
            {m && <p>{m.grounded} exact chains · {m.submitted} control submissions · {m.review} awaiting review · {m.seconds}s · {m.usage.prompt_tokens} input / {m.usage.completion_tokens} output tokens</p>}
            <ol className="grid md:grid-cols-2 gap-2 font-mono text-xs mt-4">{row.positions.map((chain,i)=>
              <li key={i}><span className="text-muted">#{i+1} </span>{chain.map(n=>n===null?"×":number(n)).join(" → ")} {m?.solved.includes(i) && "✓"}</li>)}</ol>
          </div>
        </details>
      })}
    </section>
    <div className="grid md:grid-cols-2 gap-10 max-w-5xl">
      <div><h2 className="font-serif text-3xl mb-2">Two different questions</h2>Prefix runs measure what fits. Matched runs retain every control and thin surrounding code while preserving order. Compare matched rows with full context to isolate sensitivity to extra code. Import tracing follows Python imports from candidate files.</div>
      <div><h2 className="font-serif text-3xl mb-2">What earns credit?</h2>Exact ordered citations in supplied evidence plus the right prediction, once per chain. Reasoning quality and natural findings require separate review. These controls alone cannot establish that 4M is necessary.</div>
    </div>
    <p className="mt-10 font-mono text-xs break-all text-muted">Run {data.fingerprint}</p>
  </main></>;
}
