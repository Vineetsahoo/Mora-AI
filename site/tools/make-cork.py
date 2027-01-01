"""Draws public/scene/cork.webp: pressed cork granules, seamless. Needs numpy, scipy and pillow."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

N, rng = 1024, np.random.default_rng(3)


def field(count):
    """Distance to the nearest and second nearest granule, wrapping round, and which granule it is."""
    at = rng.random((count, 2)) * N
    tiled = np.concatenate([at + (x * N, y * N) for x in (-1, 0, 1) for y in (-1, 0, 1)])
    yy, xx = np.mgrid[0:N, 0:N]
    warp = [gaussian_filter(rng.standard_normal((N, N)), 3, mode="wrap") * 12 for _ in range(2)]
    d, i = cKDTree(tiled).query(np.stack([yy + warp[0], xx + warp[1]], -1).reshape(-1, 2), k=2, workers=-1)
    return d[:, 0].reshape(N, N), d[:, 1].reshape(N, N), i[:, 0].reshape(N, N) % count


coarse, fine = field(9000), field(34000)
grain = lambda f, n, low, high: (low + (high - low) * rng.random(n))[f[2]]
gap = np.clip((coarse[1] - coarse[0]) / 2.6, 0, 1) ** 0.5
light = grain(coarse, 9000, 0.86, 1.10) * grain(fine, 34000, 0.90, 1.10)
bark = gaussian_filter((rng.random(9000) < 0.045)[coarse[2]].astype(float), 0.9, mode="wrap")
pits = gaussian_filter((rng.random(34000) < 0.03)[fine[2]].astype(float), 0.7, mode="wrap")
fibre = gaussian_filter(rng.standard_normal((N, N)), 0.9, mode="wrap") * 0.16
blotch = gaussian_filter(rng.standard_normal((N, N)), 34, mode="wrap") * 4
value = light * (0.76 + 0.24 * gap) * (1 - 0.50 * bark) * (1 - 0.38 * pits) + fibre + blotch * 0.05
hue = np.stack([np.full((N, N), 204.0), grain(coarse, 9000, 143, 150), grain(coarse, 9000, 88, 97)], -1)
Image.fromarray(np.clip(hue * value[..., None], 0, 255).astype("uint8")).save("public/scene/cork.webp", quality=74, method=6)
