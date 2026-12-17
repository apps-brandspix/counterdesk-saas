import { EventEmitter } from 'node:events';
import { Injectable } from '@nestjs/common';

export interface RealtimeEvent {
  type: string;
  entity_id?: string;
  tenant_id?: string;
  version?: number;
  ts: string;
}

@Injectable()
export class RealtimeBusService {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(500);
  }

  emitTenant(tenantId: string, payload: Omit<RealtimeEvent, 'ts' | 'tenant_id'>): void {
    const event: RealtimeEvent = {
      ...payload,
      tenant_id: tenantId,
      ts: new Date().toISOString(),
    };
    this.emitter.emit(`tenant:${tenantId}`, event);
  }

  emitMaster(payload: Omit<RealtimeEvent, 'ts'>): void {
    const event: RealtimeEvent = {
      ...payload,
      ts: new Date().toISOString(),
    };
    this.emitter.emit('master', event);
  }

  subscribeTenant(tenantId: string, handler: (event: RealtimeEvent) => void): () => void {
    const channel = `tenant:${tenantId}`;
    this.emitter.on(channel, handler);
    return () => {
      this.emitter.off(channel, handler);
    };
  }

  subscribeMaster(handler: (event: RealtimeEvent) => void): () => void {
    this.emitter.on('master', handler);
    return () => {
      this.emitter.off('master', handler);
    };
  }
}
