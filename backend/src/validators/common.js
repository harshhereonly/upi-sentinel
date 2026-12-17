const { z } = require('zod');

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'must be a valid id');
const idParams = { params: z.object({ id: objectId }) };
const csvEnum = (values) =>
  z.string().transform((s) => s.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean))
    .pipe(z.array(z.enum(values)).min(1));

module.exports = { objectId, idParams, csvEnum };
