package com.yuma.oa;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class OaApplication {
    /** 启动 OA 后端应用。 */
    public static void main(String[] args) {
        SpringApplication.run(OaApplication.class, args);
    }
}
