import { type Job, UnrecoverableError } from 'bullmq';
import { ImageDecodeError } from '../services/image-file';
import { ImageJob, type ImageJobData } from '../services/image-jobs';
import { ImagesProcessor } from './images.processor';

const job = (name: string, attemptsMade = 0) =>
  ({
    name,
    data: { imageId: 'image-1' },
    attemptsMade,
    opts: { attempts: 3 },
  }) as Job<ImageJobData>;

function setup() {
  const images = {
    process: jest.fn().mockResolvedValue(true),
    fail: jest.fn().mockResolvedValue(undefined),
    purge: jest.fn().mockResolvedValue(true),
    sweep: jest.fn().mockResolvedValue({}),
  };
  const cls = { run: (work: () => unknown) => work(), set: jest.fn() };
  const processor = new ImagesProcessor({} as never, images as never, cls as never);
  return { images, processor };
}

describe('ImagesProcessor', () => {
  it('runs each job', async () => {
    const { images, processor } = setup();
    await processor.process(job(ImageJob.PROCESS));
    await processor.process(job(ImageJob.PURGE));
    await processor.process(job(ImageJob.SWEEP));
    expect(images.process).toHaveBeenCalledWith('image-1');
    expect(images.purge).toHaveBeenCalledWith('image-1');
    expect(images.sweep).toHaveBeenCalled();
    expect(images.fail).not.toHaveBeenCalled();
  });

  it('fails a damaged image at once, without retrying', async () => {
    const { images, processor } = setup();
    images.process.mockRejectedValue(new ImageDecodeError(new Error('bad')));
    await expect(processor.process(job(ImageJob.PROCESS))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(images.fail).toHaveBeenCalledWith('image-1');
  });

  it('retries other errors and fails the image only after the last attempt', async () => {
    const { images, processor } = setup();
    images.process.mockRejectedValue(new Error('storage down'));
    await expect(processor.process(job(ImageJob.PROCESS, 1))).rejects.toThrow('storage down');
    expect(images.fail).not.toHaveBeenCalled();
    await expect(processor.process(job(ImageJob.PROCESS, 2))).rejects.toThrow('storage down');
    expect(images.fail).toHaveBeenCalledWith('image-1');
  });
});
