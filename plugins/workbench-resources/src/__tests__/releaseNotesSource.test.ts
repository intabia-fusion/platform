//
// Copyright © 2026 Intabia Fusion.
//
// Licensed under the Eclipse Public License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may
// obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
//
// See the License for the specific language governing permissions and
// limitations under the License.
//

import { loadPublishedReleaseNotes, parseReleaseNotes } from '../releaseNotesSource'

const docs = new URL('https://platform.example/docs/')

describe('published release notes', () => {
  it('only accepts the requested version', () => {
    expect(parseReleaseNotes({ version: '0.8.80', sections: {} }, '0.8.81', docs)).toBeUndefined()
  })

  it('resolves documentation assets and retains text when a media item is invalid', () => {
    const notes = parseReleaseNotes(
      {
        version: '0.8.81',
        featured: true,
        sections: {
          added: [
            {
              title: 'Update',
              media: [
                {
                  type: 'image',
                  src: 'release-media/screen.jpg',
                  thumbnail: '/docs/release-media/thumb.jpg',
                  alt: 'Screen'
                },
                { type: 'video', src: '/docs/release-media/video.mp4', poster: '/docs/release-media/poster.jpg' },
                { type: 'image', src: 'https://other.example/screen.jpg', alt: 'External' },
                { type: 'video', src: '/files/private.mp4' }
              ]
            }
          ]
        }
      },
      '0.8.81',
      docs
    )

    expect(notes?.sections.added).toEqual([
      {
        title: 'Update',
        media: [
          {
            type: 'image',
            src: docs.href + 'release-media/screen.jpg',
            thumbnail: docs.href + 'release-media/thumb.jpg',
            alt: 'Screen'
          },
          { type: 'video', src: docs.href + 'release-media/video.mp4', poster: docs.href + 'release-media/poster.jpg' }
        ]
      }
    ])
  })

  it('can fetch a note on a later visit after a missing response', async () => {
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ version: '0.8.81', sections: { fixed: [{ title: 'Fix' }] } }))
    try {
      expect(await loadPublishedReleaseNotes(docs.origin, '0.8.81')).toBeUndefined()
      expect((await loadPublishedReleaseNotes(docs.origin, '0.8.81'))?.sections.fixed?.[0]?.title).toBe('Fix')
      expect(fetch).toHaveBeenLastCalledWith(new URL('release-notes/v0.8.81.json', docs), { cache: 'no-cache' })
    } finally {
      fetch.mockRestore()
    }
  })

  it.each(['', ' \t '])('uses the change title for a blank image description (%j)', (alt) => {
    const note = parseReleaseNotes(
      {
        version: '0.8.81',
        sections: {
          fixed: [{ title: 'Updated layout', media: [{ type: 'image', src: 'release-media/screen.jpg', alt }] }]
        }
      },
      '0.8.81',
      docs
    )

    expect(note?.sections.fixed?.[0]?.media?.[0]).toMatchObject({ type: 'image', alt: 'Updated layout' })
  })
})
