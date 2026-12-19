import { defineEnvVars } from '@sveltejs/kit/env';

const optional = { schema: (input: string | undefined) => input ?? '' };

export const variables = defineEnvVars({
	PUBLIC_BASE_URL: { public: true, ...optional },
	GOATCOUNTER_API_KEY: optional,
	GOATCOUNTER_URL: optional,
	API_BASE_URL: optional,
	API_USERNAME: optional,
	API_PASSWORD: optional,
});
