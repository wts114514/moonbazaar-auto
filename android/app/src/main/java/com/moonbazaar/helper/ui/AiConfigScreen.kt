package com.moonbazaar.helper.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.moonbazaar.helper.data.AiRepository

/** AI 答题配置：自备 API Key（Keystore 加密、不上传）、模板 / 人设 / 被踢共享（支持本地兜底） */
@Composable
internal fun AiConfigScreen(
    repo: AiRepository,
    onClose: () -> Unit,
    modifier: Modifier = Modifier
) {
    var keyInput by remember { mutableStateOf("") }
    var persona by remember { mutableStateOf(repo.getPersona()) }
    var templates by remember { mutableStateOf(repo.getTemplates()) }
    var note by remember { mutableStateOf(if (repo.apiKeyConfigured()) "自备 Key：已加密保存（不会上传或回显）" else "自备 Key：未配置，可直接使用云端 AI") }

    Column(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        Text("🤖 AI 答题配置", style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(4.dp))
        Text("自备 Key 仅经 Android Keystore 加密保存在本机，不随请求上传服务器；模板/人设/被踢共享接口不存在时自动使用本地数据。",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.outline)
        Spacer(Modifier.height(12.dp))

        OutlinedTextField(
            value = keyInput,
            onValueChange = { keyInput = it },
            label = { Text("自备 API Key（留空则清除已保存 Key）") },
            visualTransformation = PasswordVisualTransformation(),
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )
        Row(Modifier.fillMaxWidth().padding(top = 8.dp)) {
            Button(onClick = {
                repo.setOwnApiKey(keyInput)
                keyInput = ""
                note = if (repo.apiKeyConfigured()) "自备 Key：已加密保存" else "自备 Key：已清除"
            }) { Text("加密保存 Key") }
            Spacer(Modifier.weight(1f))
            OutlinedButton(onClick = {
                repo.syncSharedDataAsync { ok ->
                    persona = repo.getPersona()
                    templates = repo.getTemplates()
                    note = if (ok) "云端共享已同步" else "云端接口不可用，已保留本地兜底数据"
                }
            }) { Text("同步共享") }
        }
        Spacer(Modifier.height(8.dp))
        Text(note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)

        Spacer(Modifier.height(16.dp))
        OutlinedTextField(
            value = persona,
            onValueChange = { persona = it; repo.setPersona(it) },
            label = { Text("答题人设") },
            minLines = 4,
            modifier = Modifier.fillMaxWidth()
        )
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(
            value = templates,
            onValueChange = { templates = it; repo.setTemplates(it) },
            label = { Text("答案模板（JSON 数组）") },
            minLines = 5,
            modifier = Modifier.fillMaxWidth()
        )
        Spacer(Modifier.height(16.dp))
        OutlinedButton(onClick = onClose, modifier = Modifier.fillMaxWidth()) { Text("返回") }
    }
}
