import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

import { S3ImageStorageService } from './s3-image-storage.service.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

const configFor = (
  values: Record<string, string | undefined>,
): ConfigService =>
  ({
    get: (key: string) => values[key],
    getOrThrow: (key: string) => {
      const value = values[key];
      if (value === undefined) {
        throw new Error(`Missing test config value: ${key}`);
      }
      return value;
    },
  }) as unknown as ConfigService;

const s3Values = {
  IMAGE_STORAGE: 's3',
  AWS_REGION: 'us-east-1',
  S3_BUCKET: 'inventory-product-images',
  S3_PUBLIC_BASE_URL: 'http://localhost:4566',
  AWS_ENDPOINT_URL: 'http://host.docker.internal:4566',
};

const fakeClient = () => {
  const send = vi.fn().mockResolvedValue({});
  return { client: { send } as unknown as S3Client, send };
};

describe('S3ImageStorageService', () => {
  it('uploads under products/<uuid>.<ext> and returns a browser-facing URL', async () => {
    const { client, send } = fakeClient();
    const store = new S3ImageStorageService(configFor(s3Values), client);

    const imageUrl = await store.upload({
      buffer: PNG,
      extension: 'png',
      contentType: 'image/png',
    });

    expect(imageUrl).toBe(
      'http://localhost:4566/inventory-product-images/products/' +
        imageUrl.split('/products/')[1],
    );
    expect(imageUrl).toMatch(
      /^http:\/\/localhost:4566\/inventory-product-images\/products\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/,
    );
    // The Docker-internal endpoint must never leak into stored URLs.
    expect(imageUrl).not.toContain('host.docker.internal');

    expect(send).toHaveBeenCalledTimes(1);
    const command = send.mock.calls[0][0];
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: 'inventory-product-images',
      Key: imageUrl.split('/inventory-product-images/')[1],
      Body: PNG,
      ContentType: 'image/png',
    });
  });

  it('sends the detected content type for each supported format', async () => {
    const { client, send } = fakeClient();
    const store = new S3ImageStorageService(configFor(s3Values), client);

    await store.upload({
      buffer: PNG,
      extension: 'webp',
      contentType: 'image/webp',
    });

    expect(send.mock.calls[0][0].input.ContentType).toBe('image/webp');
  });

  it('deletes a valid product image URL', async () => {
    const { client, send } = fakeClient();
    const store = new S3ImageStorageService(configFor(s3Values), client);

    const imageUrl = await store.upload({
      buffer: PNG,
      extension: 'png',
      contentType: 'image/png',
    });
    send.mockClear();

    await store.delete(imageUrl);

    expect(send).toHaveBeenCalledTimes(1);
    const command = send.mock.calls[0][0];
    expect(command).toBeInstanceOf(DeleteObjectCommand);
    expect(command.input).toEqual({
      Bucket: 'inventory-product-images',
      Key: imageUrl.split('/inventory-product-images/')[1],
    });
  });

  it.each([
    ['an external URL', 'https://example.com/products/00000000-0000-4000-8000-000000000000.png'],
    ['another bucket', 'http://localhost:4566/other-bucket/products/00000000-0000-4000-8000-000000000000.png'],
    ['another prefix', 'http://localhost:4566/inventory-product-images/invoices/00000000-0000-4000-8000-000000000000.png'],
    ['path traversal', 'http://localhost:4566/inventory-product-images/products/../secret.png'],
    ['a hand-written key', 'http://localhost:4566/inventory-product-images/products/hand-made.png'],
    ['a nested key', 'http://localhost:4566/inventory-product-images/products/nested/00000000-0000-4000-8000-000000000000.png'],
    ['a non-image key', 'http://localhost:4566/inventory-product-images/products/00000000-0000-4000-8000-000000000000.exe'],
  ])('refuses to delete %s', async (_label, candidate) => {
    const { client, send } = fakeClient();
    const store = new S3ImageStorageService(configFor(s3Values), client);

    expect(store.owns(candidate)).toBe(false);
    await expect(store.delete(candidate)).resolves.toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });

  it('logs and swallows delete failures', async () => {
    const send = vi.fn().mockRejectedValue(new Error('network down'));
    const store = new S3ImageStorageService(configFor(s3Values), {
      send,
    } as unknown as S3Client);

    await expect(
      store.delete(
        'http://localhost:4566/inventory-product-images/products/00000000-0000-4000-8000-000000000000.png',
      ),
    ).resolves.toBeUndefined();
  });

  it('stays disabled when IMAGE_STORAGE is not s3', async () => {
    const { client, send } = fakeClient();
    const store = new S3ImageStorageService(
      configFor({ IMAGE_STORAGE: 'local' }),
      client,
    );

    expect(store.isEnabled).toBe(false);
    expect(store.owns(s3Values.S3_PUBLIC_BASE_URL)).toBe(false);
    await expect(
      store.upload({ buffer: PNG, extension: 'png', contentType: 'image/png' }),
    ).rejects.toThrow('S3 image storage is not enabled');
    expect(send).not.toHaveBeenCalled();
  });

  it('defaults to local mode when IMAGE_STORAGE is unset', () => {
    const store = new S3ImageStorageService(configFor({}));

    expect(store.isEnabled).toBe(false);
  });
});
