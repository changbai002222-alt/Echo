import { createDefaultAdapterRegistry, type AdapterRegistry } from "@/adapters/registry";
import { getDb, type EchoDatabase } from "@/db/client";
import { createLLMProvider, isUsingMockLLM, type LLMProvider } from "@/core/llm";
import { CorpusExtractor } from "@/core/persona/extractor";
import { EchoPipeline } from "@/core/pipeline/service";

export interface EchoRuntime {
  db: EchoDatabase;
  llm: LLMProvider;
  isMockLlm: boolean;
  adapters: AdapterRegistry;
  pipeline: EchoPipeline;
  extractor: CorpusExtractor;
}

export function getEchoRuntime(dbPath?: string): EchoRuntime {
  const db = getDb(dbPath);
  const llm = createLLMProvider();
  const adapters = createDefaultAdapterRegistry(db);
  const pipeline = new EchoPipeline(db, llm, adapters);
  const extractor = new CorpusExtractor(db, llm);

  return {
    db,
    llm,
    isMockLlm: isUsingMockLLM(),
    adapters,
    pipeline,
    extractor,
  };
}
