import { classify } from '../providers/sdk/net.ts'; for (const ip of ['64:ff9b::6812:1b04', '198.18.0.5', '8.8.8.8', '100.64.0.1', '192.168.1.2']) console.log(ip, classify(ip));
