import { config } from './config';
import { createApp } from './app';

createApp().listen(config.PORT, () => {
  console.log(`routiva-backend listening on :${config.PORT}`);
});
