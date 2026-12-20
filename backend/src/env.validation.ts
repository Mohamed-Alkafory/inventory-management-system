export function envValidation(config: Record<string, unknown>) {
  if (!config.DATABASE_URL) {
    throw new Error('DATABASE_URL is required');
  }

  if (!config.JWT_SECRET) {
    throw new Error('JWT_SECRET is required');
  }

  if (!config.CORS_ORIGIN) {
    throw new Error('CORS_ORIGIN is required');
  }

  const port = config.PORT === undefined ? 3000 : Number(config.PORT);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid port number');
  }

  if (
    config.UPLOADS_DIR !== undefined &&
    (typeof config.UPLOADS_DIR !== 'string' ||
      config.UPLOADS_DIR.trim() === '')
  ) {
    throw new Error('UPLOADS_DIR must be a non-empty string when provided');
  }

  const imageStorage =
    typeof config.IMAGE_STORAGE === 'string'
      ? config.IMAGE_STORAGE.trim().toLowerCase()
      : 'local';

  if (imageStorage !== 'local' && imageStorage !== 's3') {
    throw new Error("IMAGE_STORAGE must be either 'local' or 's3'");
  }

  if (imageStorage === 's3') {
    for (const key of ['AWS_REGION', 'S3_BUCKET', 'S3_PUBLIC_BASE_URL']) {
      const value = config[key];
      if (typeof value !== 'string' || value.trim() === '') {
        throw new Error(`${key} is required when IMAGE_STORAGE=s3`);
      }
    }

    assertHttpUrl('S3_PUBLIC_BASE_URL', config.S3_PUBLIC_BASE_URL as string);
  }

  // An empty value means "unset" so the example env file (AWS_ENDPOINT_URL=)
  // keeps local mode working without a custom endpoint.
  if (
    config.AWS_ENDPOINT_URL !== undefined &&
    config.AWS_ENDPOINT_URL !== null
  ) {
    if (typeof config.AWS_ENDPOINT_URL !== 'string') {
      throw new Error('AWS_ENDPOINT_URL must be a string when provided');
    }

    const endpoint = config.AWS_ENDPOINT_URL.trim();
    if (endpoint !== '') {
      assertHttpUrl('AWS_ENDPOINT_URL', endpoint);
    }
  }

  return {
    ...config,
    PORT: port,
    IMAGE_STORAGE: imageStorage,
  };
}

/** S3 and endpoint URLs must be absolute http(s) URLs. */
function assertHttpUrl(name: string, value: string): void {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid absolute URL`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${name} must use http or https`);
  }
}
