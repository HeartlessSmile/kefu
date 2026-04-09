import jwt, { SignOptions } from "jsonwebtoken";
import { AppError } from "../common/app-error";
import { UsersService } from "./users.service";

export class AuthService {
  constructor(private readonly users: UsersService) {}

  async register(email: string, password: string) {
    const user = await this.users.create(email, password);
    return { id: user.id, email: user.email, createdAt: user.createdAt };
  }

  async login(email: string, password: string) {
    const user = await this.users.findByEmail(email);
    if (!user) throw new AppError(401, "邮箱或密码错误");

    const ok = await this.users.verifyPassword(user, password);
    if (!ok) throw new AppError(401, "邮箱或密码错误");

    const secret = process.env.JWT_SECRET ?? "dev_secret_change_me";
    const expiresIn = (process.env.JWT_EXPIRES_IN ?? "7d") as SignOptions["expiresIn"];
    const accessToken = jwt.sign({ sub: user.id, email: user.email }, secret, { expiresIn });

    return { accessToken };
  }
}
