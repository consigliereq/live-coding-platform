import { Global, Module } from '@nestjs/common';
import { YjsService } from './yjs.service';

@Global()
@Module({
  providers: [YjsService],
  exports: [YjsService],
})
export class CollabModule {}
