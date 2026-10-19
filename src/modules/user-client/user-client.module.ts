import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { UserClientService } from './user-client.service';

@Module({
  imports: [HttpModule],
  providers: [UserClientService],
  exports: [UserClientService],
})
export class UserClientModule {}
