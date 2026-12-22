# @openstudy/schemas

[Zod](https://zod.dev) schemas and TypeScript types for every input and output of [OpenStudy](https://github.com/Ethdia27/OpenStudy).

```bash
npm install @openstudy/schemas
```

```ts
import { assessmentInputSchema, type Assessment } from '@openstudy/schemas';

const result = assessmentInputSchema.safeParse(formData);
if (!result.success) console.log(result.error.issues);
```

`@openstudy/core` exports all of this too. Install this package on its own when you only need validation or types, for example in a web form.

Documentation: [data and file formats](https://github.com/Ethdia27/OpenStudy/blob/main/docs/data-schema.md).
