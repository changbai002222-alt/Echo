import type { EchoDatabase } from "@/db/client";
import type { PlatformAdapter } from "./types";
import { SandboxAdapter } from "./sandbox";

export class AdapterRegistry {
  private readonly adapters = new Map<string, PlatformAdapter>();

  public register(adapter: PlatformAdapter): void {
    this.adapters.set(adapter.id, adapter);
  }

  public get(adapterId: string): PlatformAdapter {
    const found = this.adapters.get(adapterId);
    if (!found) {
      throw new Error(`未注册的平台适配器：${adapterId}`);
    }
    return found;
  }

  public list(): PlatformAdapter[] {
    return Array.from(this.adapters.values());
  }
}

export function createDefaultAdapterRegistry(db: EchoDatabase): AdapterRegistry {
  const registry = new AdapterRegistry();
  registry.register(new SandboxAdapter(db));
  return registry;
}
