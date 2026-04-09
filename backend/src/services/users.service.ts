import bcrypt from "bcrypt";
import { Repository } from "typeorm";
import { User } from "../persistence/entities/user.entity";
import { getDataSource } from "../persistence/data-source";
import { AppError } from "../common/app-error";

export class UsersService {
  private get usersRepo(): Repository<User> {
    return getDataSource().getRepository(User);
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepo.findOne({ where: { email } });
  }

  async create(email: string, password: string): Promise<User> {
    const exists = await this.findByEmail(email);
    if (exists) throw new AppError(409, "邮箱已注册");

    const passwordHash = await bcrypt.hash(password, 10);
    const user = this.usersRepo.create({ email, passwordHash });
    return this.usersRepo.save(user);
  }

  async verifyPassword(user: User, password: string): Promise<boolean> {
    return bcrypt.compare(password, user.passwordHash);
  }
}
