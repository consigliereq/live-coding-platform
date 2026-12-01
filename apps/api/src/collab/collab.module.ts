import { Global, Module } from '@nestjs/common';
import { SignalingService } from './signaling.service';
import { YjsService } from './yjs.service';

@Global()
@Module({
  providers: [YjsService, SignalingService],
  exports: [YjsService, SignalingService],
})
export class CollabModule {}
