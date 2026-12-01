import { environment } from '../../../environments/environment';
import { HttpClient } from '@angular/common/http';

import {
  Injectable,
  inject
} from '@angular/core';

import { firstValueFrom } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class GeminiTtsApiService {

  private readonly http = inject(HttpClient);

  private readonly endpoint =
    `${environment.apiUrl}/ai/tts`;

 generate(
  text: string,
  voice = 'Kore',
  speed?: number
): Promise<Blob> {

  return firstValueFrom(

    this.http.post(

      this.endpoint,

      {
        text,
        voice,

        ...(speed !== undefined
          ? { speed }
          : {})
      },

      {
        responseType: 'blob'
      }
    )
  );
}
}