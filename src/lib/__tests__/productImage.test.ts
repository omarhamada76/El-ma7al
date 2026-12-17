import { uploadWithInlineFallback } from '../productImage'

const image = 'data:image/jpeg;base64,/9j/2Q=='

describe('product image persistence', () => {
  test('uses the public URL when Storage succeeds', async () => {
    const upload = jest.fn().mockResolvedValue('https://example.com/photo.jpg')
    await expect(uploadWithInlineFallback(image, upload)).resolves.toBe('https://example.com/photo.jpg')
    expect(upload).toHaveBeenCalledWith(image)
  })

  test.each(['network failure', 'permission denied', 'bucket unavailable'])(
    'retains the selected image on %s', async (message) => {
      const warning = jest.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        await expect(uploadWithInlineFallback(image, async () => { throw new Error(message) })).resolves.toBe(image)
      } finally {
        warning.mockRestore()
      }
    }
  )

  test('rejects invalid or oversized images before upload', async () => {
    const upload = jest.fn()
    await expect(uploadWithInlineFallback('data:text/html;base64,AAAA', upload)).rejects.toThrow()
    await expect(uploadWithInlineFallback('data:image/jpeg;base64,' + 'A'.repeat(800_000), upload)).rejects.toThrow('كبيرة')
    expect(upload).not.toHaveBeenCalled()
  })
})
