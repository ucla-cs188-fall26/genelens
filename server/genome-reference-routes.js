// Registration is explicit and side-effect free on import. Bootstrap invokes
// this at the original position, after model artifacts and before guide routes.
export function installGenomeReferenceRoutes(app, {chromosomes, demonstration, chromosomeOverview, catalog, trackSchema, search, region, trackData}) {
  app.get("/api/genome/:genome/chromosomes", async (req, res) =>
    res.json(await chromosomes(req.params.genome)),
  );
  app.get('/api/demo',async(req,res)=>res.json(await demonstration()));
  app.get("/api/genome/:genome/chromosome-overview",async(req,res)=>
    res.json(await chromosomeOverview(req.params.genome,req.query.chrom)),
  );
  app.get("/api/genome/:genome/tracks", async (req, res) =>
    res.json(await catalog(req.params.genome, {hubUrl:req.query.hubUrl})),
  );
  app.get("/api/genome/:genome/schema", async (req,res) =>
    res.json(await trackSchema(req.params.genome,req.query.id,{hubUrl:req.query.hubUrl})),
  );
  app.get("/api/genome/:genome/search", async (req, res) =>
    res.json(await search(req.params.genome, req.query.q)),
  );
  app.get("/api/region", async (req, res) =>
    res.json(
      await region({ ...req.query, tracks: req.query.tracks !== "false" }),
    ),
  );
  app.get("/api/track", async (req, res) => {
    const { genome, chrom, id, kind } = req.query,
      start = Number(req.query.start),
      end = Number(req.query.end);
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end <= start ||
      end > 5000000000
    )
      throw Object.assign(new Error("Track coordinates must be safe integers with 0 <= start < end <= 5,000,000,000."), {status:400});
    res.json(await trackData(genome, chrom, start, end, id, kind, {hubUrl:req.query.hubUrl}));
  });
}
