import { Injectable, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { ageOn, clubClock } from '../common/dates.js';
import type { Member, MyProfile } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { location, profile, user } from '../database/schema.js';
import { PictureStorage, pictureUrl } from '../pictures/picture-storage.js';
import type { ProfileForm } from './profile.schema.js';

@Injectable()
export class ProfilesService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly pictures: PictureStorage,
  ) {}

  /** What librarians may see. Gender and date of birth are left out. */
  async member(id: string): Promise<Member> {
    const { member } = await this.find(id);
    return member;
  }

  async mine(id: string): Promise<MyProfile> {
    const { member, gender, birthDate } = await this.find(id);
    const age = birthDate ? ageOn(birthDate, clubClock(new Date()).day) : null;
    return { ...member, gender, birthDate, age };
  }

  async save(
    id: string,
    { name, removePhoto, ...about }: ProfileForm,
    upload?: Buffer,
  ): Promise<MyProfile> {
    const [before] = await this.db
      .select({ photoKey: profile.photoKey })
      .from(profile)
      .where(eq(profile.userId, id));
    const oldKey = before?.photoKey ?? null;
    const newKey = upload ? await this.pictures.save('photos', upload) : null;
    const photoKey = newKey ?? (removePhoto ? null : oldKey);
    try {
      await this.db.transaction(async (tx) => {
        await tx.update(user).set({ name }).where(eq(user.id, id));
        await tx
          .insert(profile)
          .values({ userId: id, ...about, photoKey })
          .onConflictDoUpdate({
            target: profile.userId,
            set: { ...about, photoKey },
          });
      });
    } catch (error) {
      if (newKey) await this.pictures.remove(newKey);
      throw error;
    }
    if (oldKey && oldKey !== photoKey) await this.pictures.remove(oldKey);
    return this.mine(id);
  }

  private async find(id: string) {
    const [row] = await this.db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        cityName: location.name,
        joinedAt: user.createdAt,
        photoKey: profile.photoKey,
        tag: profile.tag,
        bio: profile.bio,
        reads: profile.reads,
        occupation: profile.occupation,
        phone: profile.phone,
        address: profile.address,
        gender: profile.gender,
        birthDate: profile.birthDate,
      })
      .from(user)
      .leftJoin(profile, eq(profile.userId, user.id))
      .leftJoin(location, eq(location.id, user.locationId))
      .where(eq(user.id, id));
    if (!row) throw new NotFoundException('That person is not in the club');
    const { photoKey, joinedAt, gender, birthDate, ...rest } = row;
    const member: Member = {
      ...rest,
      joinedAt: joinedAt.toISOString(),
      photoUrl: pictureUrl(photoKey),
    };
    return { member, gender, birthDate };
  }
}
